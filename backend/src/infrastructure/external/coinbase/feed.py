"""Coinbase Exchange ws-feed adapter implementing `MarketFeed`.

One background task owns the single upstream connection. It connects only while at least one
market is wanted (Coinbase drops connections that do not subscribe within 5 seconds), applies
subscription changes as subscribe/unsubscribe deltas, reconnects with jittered backoff, and
treats any silence longer than `stale_after_secs` as a dead link (heartbeats arrive every
second per market).
"""

import asyncio
import contextlib
import json
import logging
import random
from collections.abc import AsyncIterator

from websockets.asyncio.client import ClientConnection, connect
from websockets.exceptions import WebSocketException

from application.ports.market_feed import FeedEvent, FeedState, FeedStatus
from domain.value_objects.product_id import ProductId
from infrastructure.external.coinbase.wire_ws import (
    error_reason,
    parse_message,
    subscription_message,
)

logger = logging.getLogger(__name__)

STALE_AFTER_SECS = 5.0
BASE_BACKOFF_SECS = 1.0
MAX_BACKOFF_SECS = 30.0
EVENT_QUEUE_SIZE = 1_000
MAX_MESSAGE_BYTES = 1024 * 1024
OPEN_TIMEOUT_SECS = 10.0
DROP_LOG_EVERY = 1_000
SYNC_INTERVAL_SECS = 0.5
MAX_LOGGED_REASON = 200


class _StaleFeedError(Exception):
    """No message arrived within the staleness window."""


class CoinbaseFeed:
    """Streams trades and tickers for a changing set of markets over one WebSocket."""

    def __init__(
        self,
        url: str,
        *,
        stale_after_secs: float = STALE_AFTER_SECS,
        base_backoff_secs: float = BASE_BACKOFF_SECS,
        max_backoff_secs: float = MAX_BACKOFF_SECS,
        queue_size: int = EVENT_QUEUE_SIZE,
        sync_interval_secs: float = SYNC_INTERVAL_SECS,
    ) -> None:
        self._url = url
        self._sync_interval_secs = sync_interval_secs
        self._attempt = 0
        self._stale_after_secs = stale_after_secs
        self._base_backoff_secs = base_backoff_secs
        self._max_backoff_secs = max_backoff_secs
        self._wanted: frozenset[ProductId] = frozenset()
        self._changed = asyncio.Event()
        self._events: asyncio.Queue[FeedEvent | None] = asyncio.Queue(maxsize=queue_size)
        self._task: asyncio.Task[None] | None = None
        self._closed = False
        self._dropped = 0

    def set_products(self, products: frozenset[ProductId]) -> None:
        """Replace the wanted markets; the owner task subscribes/unsubscribes to match."""

        if self._closed:
            return
        self._wanted = frozenset(products)
        self._changed.set()

        if self._task is None or self._task.done():
            self._task = asyncio.get_running_loop().create_task(self._run())

    async def events(self) -> AsyncIterator[FeedEvent]:
        """Yield events until `aclose` is called."""

        while True:
            event = await self._events.get()

            if event is None:
                return
            yield event

    async def aclose(self) -> None:
        """Stop the owner task, close the connection, and end `events()`."""
        self._closed = True

        if self._task is not None:
            self._task.cancel()

            with contextlib.suppress(asyncio.CancelledError):
                await self._task

        while self._events.full():
            self._events.get_nowait()
        self._events.put_nowait(None)

    async def _run(self) -> None:
        while not self._closed:
            if not self._wanted:
                self._changed.clear()
                await self._changed.wait()
                continue

            try:
                async with connect(
                    self._url,
                    max_size=MAX_MESSAGE_BYTES,
                    open_timeout=OPEN_TIMEOUT_SECS,
                ) as ws:
                    await self._stream(ws)
                    continue
            except (OSError, WebSocketException, TimeoutError, _StaleFeedError) as exc:
                logger.warning("Coinbase feed disconnected: %s", exc or type(exc).__name__)
            except Exception:  # keep streaming for viewers whatever the upstream sends
                logger.exception("Coinbase feed failed unexpectedly")
            self._emit(FeedStatus(FeedState.RECONNECTING))
            await asyncio.sleep(self._backoff(self._attempt))
            self._attempt += 1

    async def _stream(self, ws: ClientConnection) -> None:
        """Subscribe, then forward messages until the link goes stale or nothing is wanted."""
        loop = asyncio.get_running_loop()
        subscribed = self._wanted
        self._changed.clear()
        await ws.send(subscription_message(subscribed))
        self._emit(FeedStatus(FeedState.LIVE))
        last_sync = loop.time()

        while True:
            # Coalesce subscription changes so viewer churn cannot flood the upstream.
            if self._changed.is_set() and loop.time() - last_sync >= self._sync_interval_secs:
                self._changed.clear()
                last_sync = loop.time()
                subscribed = await self._sync(ws, subscribed)

                if not subscribed:
                    return

            try:
                async with asyncio.timeout(self._stale_after_secs):
                    raw = await ws.recv()
            except TimeoutError as exc:
                raise _StaleFeedError(f"no message for {self._stale_after_secs}s") from exc
            self._attempt = 0  # reset backoff only once the link actually delivers data
            self._handle(raw)

    async def _sync(
        self, ws: ClientConnection, subscribed: frozenset[ProductId]
    ) -> frozenset[ProductId]:
        wanted = self._wanted
        removed = subscribed - wanted
        added = wanted - subscribed

        if removed and wanted:
            await ws.send(subscription_message(removed, subscribe=False))

        if added:
            await ws.send(subscription_message(added))
        return wanted

    def _handle(self, raw: str | bytes) -> None:
        try:
            payload: object = json.loads(raw)
        except ValueError:
            logger.warning("Coinbase feed sent non-JSON message")
            return
        reason = error_reason(payload)

        if reason is not None:
            logger.warning("Coinbase feed error: %r", reason[:MAX_LOGGED_REASON])
            return
        event = parse_message(payload)

        if event is not None:
            self._emit(event)

    def _emit(self, event: FeedEvent) -> None:
        if isinstance(event, FeedStatus) and self._events.full():
            self._events.get_nowait()  # link state must never be lost; drop the oldest event

        try:
            self._events.put_nowait(event)
        except asyncio.QueueFull:
            self._dropped += 1

            if self._dropped % DROP_LOG_EVERY == 1:
                logger.warning("feed consumer is slow; %d events dropped so far", self._dropped)

    def _backoff(self, attempt: int) -> float:
        ceiling = min(self._max_backoff_secs, self._base_backoff_secs * (2.0**attempt))
        return ceiling * random.uniform(0.5, 1.0)
