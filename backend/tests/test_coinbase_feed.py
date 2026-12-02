"""`CoinbaseFeed` against a local WebSocket server standing in for Coinbase."""

import asyncio
import json
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager

from websockets.asyncio.server import ServerConnection, serve

from application.ports.market_feed import FeedEvent, FeedState, FeedStatus, TradeEvent
from conftest import load_fixture_text
from domain.value_objects.product_id import ProductId
from infrastructure.external.coinbase.feed import CoinbaseFeed

BTC = ProductId.parse("BTC-USD")
ETH = ProductId.parse("ETH-USD")
TICK_SECS = 0.02

type Handler = Callable[[ServerConnection, int], Awaitable[None]]


class _FakeCoinbase:
    """Records subscription frames and runs a scripted handler per connection."""

    def __init__(self) -> None:
        self.handler: Handler | None = None
        self.connections = 0
        self.frames: list[dict[str, object]] = []

    async def record(self, ws: ServerConnection) -> None:
        self.frames.append(json.loads(await ws.recv()))

    async def stream_heartbeats(self, ws: ServerConnection) -> None:
        """Accept the subscribe, send one trade, then heartbeat and record later frames."""
        await self.record(ws)
        await ws.send(load_fixture_text("ws_match.json"))
        while True:
            try:
                async with asyncio.timeout(TICK_SECS):
                    self.frames.append(json.loads(await ws.recv()))
            except TimeoutError:
                await ws.send(load_fixture_text("ws_heartbeat.json"))

    async def __call__(self, ws: ServerConnection) -> None:
        self.connections += 1
        if self.handler is not None:
            await self.handler(ws, self.connections)


async def test_subscribes_goes_live_and_forwards_trades() -> None:
    fake = _FakeCoinbase()

    async def handler(ws: ServerConnection, _n: int) -> None:
        await fake.stream_heartbeats(ws)

    fake.handler = handler
    async with _server(fake) as url:
        feed = CoinbaseFeed(url)
        feed.set_products(frozenset({BTC}))
        events = await _collect(feed, 2)
        await feed.aclose()

    assert events[0] == FeedStatus(FeedState.LIVE)
    assert isinstance(events[1], TradeEvent)
    assert fake.frames[0] == {
        "type": "subscribe",
        "product_ids": ["BTC-USD"],
        "channels": ["matches", "ticker", "heartbeat"],
    }


async def test_reconnects_and_resubscribes_after_drop() -> None:
    fake = _FakeCoinbase()

    async def handler(ws: ServerConnection, n: int) -> None:
        if n == 1:
            await fake.record(ws)
            return  # closing the connection simulates an upstream drop
        await fake.stream_heartbeats(ws)

    fake.handler = handler
    async with _server(fake) as url:
        feed = CoinbaseFeed(url, base_backoff_secs=0.01)
        feed.set_products(frozenset({BTC}))
        events = await _collect(feed, 4)
        await feed.aclose()

    states = [event.state for event in events if isinstance(event, FeedStatus)]
    assert states == [FeedState.LIVE, FeedState.RECONNECTING, FeedState.LIVE]
    assert fake.connections == 2
    assert [frame["product_ids"] for frame in fake.frames[:2]] == [["BTC-USD"], ["BTC-USD"]]


async def test_silent_link_is_treated_as_stale() -> None:
    fake = _FakeCoinbase()

    async def handler(ws: ServerConnection, n: int) -> None:
        if n == 1:
            await fake.record(ws)
            await asyncio.sleep(1)  # say nothing: the watchdog must give up first
            return
        await fake.stream_heartbeats(ws)

    fake.handler = handler
    async with _server(fake) as url:
        feed = CoinbaseFeed(url, stale_after_secs=0.1, base_backoff_secs=0.01)
        feed.set_products(frozenset({BTC}))
        events = await _collect(feed, 3)
        await feed.aclose()

    assert events[1] == FeedStatus(FeedState.RECONNECTING)
    assert fake.connections == 2


async def test_product_changes_are_sent_as_deltas() -> None:
    fake = _FakeCoinbase()

    async def handler(ws: ServerConnection, _n: int) -> None:
        await fake.stream_heartbeats(ws)

    fake.handler = handler
    async with _server(fake) as url:
        feed = CoinbaseFeed(url, sync_interval_secs=0.0)
        feed.set_products(frozenset({BTC}))
        await _collect(feed, 1)
        feed.set_products(frozenset({BTC, ETH}))
        await asyncio.sleep(TICK_SECS * 10)
        feed.set_products(frozenset({ETH}))
        await asyncio.sleep(TICK_SECS * 10)
        await feed.aclose()

    assert [(frame["type"], frame["product_ids"]) for frame in fake.frames] == [
        ("subscribe", ["BTC-USD"]),
        ("subscribe", ["ETH-USD"]),
        ("unsubscribe", ["BTC-USD"]),
    ]


async def test_no_connection_until_a_market_is_wanted_and_close_ends_events() -> None:
    fake = _FakeCoinbase()
    async with _server(fake) as url:
        feed = CoinbaseFeed(url)
        feed.set_products(frozenset())
        await asyncio.sleep(TICK_SECS * 5)
        await feed.aclose()
        remaining = [event async for event in feed.events()]

    assert fake.connections == 0
    assert remaining == []


@asynccontextmanager
async def _server(fake: _FakeCoinbase) -> AsyncIterator[str]:
    async with serve(fake, "127.0.0.1", 0) as server:
        port = next(iter(server.sockets)).getsockname()[1]
        yield f"ws://127.0.0.1:{port}"


async def _collect(feed: CoinbaseFeed, count: int) -> list[FeedEvent]:
    events: list[FeedEvent] = []

    async with asyncio.timeout(5):
        async for event in feed.events():
            events.append(event)
            if len(events) == count:
                break

    return events
