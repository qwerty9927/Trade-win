"""Fans one upstream market feed out to many live viewers.

The upstream subscription follows demand: a market is streamed while at least one viewer
watches it, and for `linger_secs` after the last one leaves so reconnecting or flapping
viewers do not churn upstream subscriptions. Each viewer gets a bounded queue, so one slow
browser cannot stall the others; a viewer that falls behind is flagged `lagged` instead.
"""

import asyncio
import contextlib
import logging
import time
from collections.abc import AsyncIterator
from dataclasses import dataclass

from application.ports.market_feed import (
    FeedEvent,
    FeedState,
    FeedStatus,
    MarketFeed,
    TickerEvent,
    TradeEvent,
)
from domain.entities.market import Ticker
from domain.value_objects.product_id import ProductId
from shared.errors import CapacityError

logger = logging.getLogger(__name__)

VIEWER_QUEUE_SIZE = 256
LINGER_SECS = 30.0
MAX_VIEWERS_PER_CLIENT = 10


@dataclass(frozen=True, slots=True)
class LiveSnapshot:
    """What a viewer needs before the first live event: link state and latest ticker."""

    state: FeedState
    ticker: Ticker | None


class Subscription:
    """One viewer's bounded stream of events for a single market."""

    def __init__(
        self, product_id: ProductId, client: str, snapshot: LiveSnapshot, queue_size: int
    ) -> None:
        self.product_id = product_id
        self.client = client
        self.snapshot = snapshot
        self.lagged = False
        self._queue: asyncio.Queue[FeedEvent] = asyncio.Queue(maxsize=queue_size)

    async def get(self) -> FeedEvent:
        """Wait for the next event."""
        return await self._queue.get()

    def offer(self, event: FeedEvent) -> None:
        """Enqueue without blocking; a full queue drops the event and marks the viewer lagged."""

        try:
            self._queue.put_nowait(event)
        except asyncio.QueueFull:
            self.lagged = True

    def take_lagged(self) -> bool:
        """Return whether events were dropped since the last call, and clear the flag."""
        lagged, self.lagged = self.lagged, False
        return lagged


class LiveMarketHub:
    """Routes feed events to the viewers of each market and tracks the upstream state."""

    def __init__(
        self,
        feed: MarketFeed,
        max_viewers: int,
        *,
        max_viewers_per_client: int = MAX_VIEWERS_PER_CLIENT,
        queue_size: int = VIEWER_QUEUE_SIZE,
        linger_secs: float = LINGER_SECS,
    ) -> None:
        self._feed = feed
        self._max_viewers = max_viewers
        self._max_per_client = max_viewers_per_client
        self._queue_size = queue_size
        self._linger_secs = linger_secs
        self._viewers: dict[ProductId, frozenset[Subscription]] = {}
        self._lingering: dict[ProductId, float] = {}
        self._clients: dict[str, int] = {}
        self._tickers: dict[ProductId, Ticker] = {}
        self._state = FeedState.CONNECTING
        self._dispatcher: asyncio.Task[None] | None = None

    def check_capacity(self, client: str) -> None:
        """Raise CapacityError when the global or per-client viewer limit is reached."""

        if self.viewer_count() >= self._max_viewers:
            raise CapacityError(f"live viewer limit of {self._max_viewers} reached")

        if self._clients.get(client, 0) >= self._max_per_client:
            raise CapacityError(f"per-client live viewer limit of {self._max_per_client} reached")

    @contextlib.asynccontextmanager
    async def subscribe(self, product_id: ProductId, client: str) -> AsyncIterator[Subscription]:
        """Watch `product_id` for the duration of the block; raises CapacityError when full."""
        self.check_capacity(client)
        self._ensure_dispatcher()
        subscription = Subscription(
            product_id,
            client,
            LiveSnapshot(self._state, self._tickers.get(product_id)),
            self._queue_size,
        )
        self._viewers = {
            **self._viewers,
            product_id: self._viewers.get(product_id, frozenset()) | {subscription},
        }
        self._clients = {**self._clients, client: self._clients.get(client, 0) + 1}
        self._sync_feed()

        try:
            yield subscription
        finally:
            self._remove(subscription)

    def viewed_products(self) -> frozenset[ProductId]:
        """Return the markets that have at least one connected viewer."""
        return frozenset(self._viewers)

    def viewer_count(self) -> int:
        """Return the number of connected viewers across all markets."""
        return sum(len(subs) for subs in self._viewers.values())

    async def aclose(self) -> None:
        """Stop routing events. The feed itself is closed by its owner."""

        if self._dispatcher is not None:
            self._dispatcher.cancel()

            with contextlib.suppress(asyncio.CancelledError):
                await self._dispatcher

    def _ensure_dispatcher(self) -> None:
        if self._dispatcher is None or self._dispatcher.done():
            self._dispatcher = asyncio.get_running_loop().create_task(self._dispatch())

    def _remove(self, subscription: Subscription) -> None:
        product_id = subscription.product_id
        remaining = self._viewers.get(product_id, frozenset()) - {subscription}
        self._viewers = {
            **{key: subs for key, subs in self._viewers.items() if key != product_id},
            **({product_id: remaining} if remaining else {}),
        }
        left = self._clients.get(subscription.client, 0) - 1
        self._clients = {
            **{key: n for key, n in self._clients.items() if key != subscription.client},
            **({subscription.client: left} if left > 0 else {}),
        }

        if not remaining:
            self._lingering = {**self._lingering, product_id: time.monotonic() + self._linger_secs}
            asyncio.get_running_loop().call_later(self._linger_secs, self._sync_feed)
        self._sync_feed()

    def _sync_feed(self) -> None:
        now = time.monotonic()
        self._lingering = {
            key: until
            for key, until in self._lingering.items()
            if until > now and key not in self._viewers
        }
        wanted = frozenset(self._viewers) | frozenset(self._lingering)
        self._tickers = {key: value for key, value in self._tickers.items() if key in wanted}

        if not wanted:
            self._state = FeedState.CONNECTING
        self._feed.set_products(wanted)

    async def _dispatch(self) -> None:
        async for event in self._feed.events():
            try:
                for subscription in self._route(event):
                    subscription.offer(event)
            except Exception:  # one bad event must not stop fan-out for every viewer
                logger.exception("failed to route live event")

    def _route(self, event: FeedEvent) -> frozenset[Subscription]:
        match event:
            case FeedStatus(state=state):
                self._state = state
                return frozenset().union(*self._viewers.values())
            case TradeEvent(trade=trade):
                return self._viewers.get(trade.product_id, frozenset())
            case TickerEvent(ticker=ticker):
                if ticker.product_id in self._viewers or ticker.product_id in self._lingering:
                    self._tickers = {**self._tickers, ticker.product_id: ticker}
                return self._viewers.get(ticker.product_id, frozenset())
