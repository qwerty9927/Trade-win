"""`LiveMarketHub` fan-out, demand-driven subscriptions, and viewer isolation."""

import asyncio
from datetime import UTC, datetime
from decimal import Decimal

import pytest

from application.ports.market_feed import FeedEvent, FeedState, FeedStatus, TickerEvent, TradeEvent
from application.services.live_market_hub import LiveMarketHub, Subscription
from conftest import FakeFeed
from domain.entities.market import Ticker, Trade
from domain.value_objects.product_id import ProductId
from shared.errors import CapacityError

BTC = ProductId.parse("BTC-USD")
ETH = ProductId.parse("ETH-USD")
NOW = datetime(2026, 11, 29, 12, 0, tzinfo=UTC)
CLIENT = "203.0.113.7"


async def test_upstream_follows_viewer_demand() -> None:
    feed = FakeFeed()
    hub = _hub(feed)

    async with hub.subscribe(BTC, CLIENT), hub.subscribe(BTC, "b"), hub.subscribe(ETH, "c"):
        assert feed.product_sets[-1] == frozenset({BTC, ETH})
        assert hub.viewer_count() == 3
    await asyncio.sleep(0.01)  # let the zero-length linger expire
    await hub.aclose()

    assert feed.product_sets[-1] == frozenset()
    assert hub.viewer_count() == 0


async def test_markets_linger_upstream_after_the_last_viewer_leaves() -> None:
    feed = FakeFeed()
    hub = _hub(feed, linger_secs=0.05)

    async with hub.subscribe(BTC, CLIENT):
        pass
    assert feed.product_sets[-1] == frozenset({BTC})
    await asyncio.sleep(0.1)
    await hub.aclose()

    assert feed.product_sets[-1] == frozenset()


async def test_trades_reach_only_viewers_of_that_market() -> None:
    feed = FakeFeed()
    hub = _hub(feed)

    async with hub.subscribe(BTC, CLIENT) as btc, hub.subscribe(ETH, CLIENT) as eth:
        feed.push(_trade(ETH, 7))
        feed.push(_trade(BTC, 8))

        assert await _next(btc) == _trade(BTC, 8)
        assert await _next(eth) == _trade(ETH, 7)
    await hub.aclose()


async def test_status_is_broadcast_and_snapshot_carries_state_and_ticker() -> None:
    feed = FakeFeed()
    hub = _hub(feed)

    async with hub.subscribe(BTC, CLIENT) as first:
        assert first.snapshot.state == FeedState.CONNECTING
        feed.push(FeedStatus(FeedState.LIVE))
        feed.push(_ticker(BTC, "123"))
        await _next(first)
        await _next(first)

        async with hub.subscribe(BTC, "other") as second:
            assert second.snapshot.state == FeedState.LIVE
            assert second.snapshot.ticker == _ticker(BTC, "123").ticker
    await hub.aclose()


async def test_slow_viewer_is_flagged_without_blocking_others() -> None:
    feed = FakeFeed()
    hub = _hub(feed, queue_size=1)

    async with hub.subscribe(BTC, CLIENT) as slow, hub.subscribe(BTC, "fast") as fast:
        feed.push(_trade(BTC, 1))
        assert await _next(fast) == _trade(BTC, 1)
        feed.push(_trade(BTC, 2))
        assert await _next(fast) == _trade(BTC, 2)

        assert slow.take_lagged() is True
        assert slow.take_lagged() is False  # reported once per overflow, then re-armed
        assert fast.take_lagged() is False
        assert await _next(slow) == _trade(BTC, 1)
    await hub.aclose()


async def test_global_and_per_client_limits_raise_capacity_error() -> None:
    hub = LiveMarketHub(FakeFeed(), max_viewers=2, max_viewers_per_client=1, linger_secs=0.0)

    async with hub.subscribe(BTC, CLIENT):
        with pytest.raises(CapacityError):
            hub.check_capacity(CLIENT)
        async with hub.subscribe(ETH, "other"):
            with pytest.raises(CapacityError):
                hub.check_capacity("third")
    await hub.aclose()


async def test_routing_error_does_not_stop_fan_out() -> None:
    feed = FakeFeed()
    hub = _hub(feed)

    async with hub.subscribe(BTC, CLIENT) as viewer:
        feed.push(object())  # type: ignore[arg-type]  # not a FeedEvent: routing fails
        feed.push(_trade(BTC, 9))
        assert await _next(viewer) == _trade(BTC, 9)
    await hub.aclose()


def _trade(product: ProductId, trade_id: int = 1) -> TradeEvent:
    return TradeEvent(Trade(product, trade_id, NOW, Decimal("100"), Decimal("0.5"), "buy"))


def _ticker(product: ProductId, price: str = "100") -> TickerEvent:
    one = Decimal("1")
    return TickerEvent(Ticker(product, Decimal(price), one, one, one, one, NOW))


def _hub(feed: FakeFeed, **kwargs: float) -> LiveMarketHub:
    options: dict[str, float] = {"linger_secs": 0.0, **kwargs}
    return LiveMarketHub(feed, max_viewers=10, **options)  # type: ignore[arg-type]


async def _next(subscription: Subscription) -> FeedEvent:
    async with asyncio.timeout(1):
        return await subscription.get()
