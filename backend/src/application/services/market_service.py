"""Market catalogue and data service with list/stats caching and failure backoff."""

import asyncio
import logging
import time
from dataclasses import dataclass
from datetime import datetime

from application.ports.market_data_provider import MarketDataProvider
from domain.entities.market import Candle, Market, MarketQuery, MarketStats
from domain.errors import NotFoundError
from domain.value_objects.interval import Interval
from domain.value_objects.product_id import ProductId
from shared.errors import AppError, UpstreamError

logger = logging.getLogger(__name__)

# After a failed refresh with no list to fall back on, fail fast for this long.
COLD_RETRY_AFTER_SECS = 5.0
# After a failed refresh while a stale list exists, keep serving it for this long.
STALE_RETRY_AFTER_SECS = 30.0
# 24h stats barely move within seconds; caching them caps provider calls from many viewers.
STATS_TTL_SECS = 10.0

type _ListState = _LoadedList | _FailedList | None


@dataclass(frozen=True, slots=True)
class _LoadedList:
    markets: tuple[Market, ...]
    refresh_at: float


@dataclass(frozen=True, slots=True)
class _FailedList:
    retry_at: float


@dataclass(frozen=True, slots=True)
class _StatsEntry:
    expires_at: float
    stats: MarketStats


class MarketService:
    """Caches the market catalogue and short-lived 24h stats over a MarketDataProvider."""

    def __init__(self, provider: MarketDataProvider, ttl_secs: float) -> None:
        self._provider = provider
        self._ttl_secs = ttl_secs
        # A single async lock serializes concurrent cache misses into one provider call.
        self._list_lock = asyncio.Lock()
        self._list_state: _ListState = None
        self._stats_lock = asyncio.Lock()
        self._stats_cache: dict[ProductId, _StatsEntry] = {}
        self._product_locks: dict[ProductId, asyncio.Lock] = {}

    async def list_markets(self, query: MarketQuery) -> list[Market]:
        """Return matching markets, exact base-currency matches first, then sorted by id."""
        markets = await self._markets()
        matching = [market for market in markets if query.matches(market)]
        matching.sort(key=query.rank)
        return matching

    async def get(self, product_id: ProductId) -> Market:
        """Return a single tradable market or raise NotFoundError."""

        for market in await self._markets():
            if market.id == product_id:
                return market
        raise NotFoundError.market_not_found(product_id.value)

    async def candles(
        self,
        product_id: ProductId,
        interval: Interval,
        end: datetime | None,
    ) -> list[Candle]:
        """Verify product exists, then fetch candles oldest first."""
        await self.get(product_id)
        return await self._provider.get_candles(product_id, interval, end)

    async def stats(self, product_id: ProductId) -> MarketStats:
        """Return rolling 24h statistics, cached per market for `STATS_TTL_SECS`."""
        await self.get(product_id)
        product_lock = await self._get_product_lock(product_id)

        async with product_lock:
            now = time.monotonic()

            async with self._stats_lock:
                entry = self._stats_cache.get(product_id)

                if entry is not None and entry.expires_at > now:
                    return entry.stats

            fresh = await self._provider.get_stats(product_id)
            now_after = time.monotonic()

            async with self._stats_lock:
                self._stats_cache = {
                    key: value
                    for key, value in self._stats_cache.items()
                    if value.expires_at > now_after
                }
                self._stats_cache[product_id] = _StatsEntry(
                    expires_at=now_after + STATS_TTL_SECS,
                    stats=fresh,
                )
            return fresh

    async def _get_product_lock(self, product_id: ProductId) -> asyncio.Lock:
        async with self._stats_lock:
            lock = self._product_locks.get(product_id)

            if lock is None:
                lock = asyncio.Lock()
                self._product_locks[product_id] = lock
            return lock

    async def _markets(self) -> tuple[Market, ...]:
        async with self._list_lock:
            now = time.monotonic()

            if isinstance(self._list_state, _LoadedList) and now < self._list_state.refresh_at:
                return self._list_state.markets

            if isinstance(self._list_state, _FailedList) and now < self._list_state.retry_at:
                raise UpstreamError("market list unavailable; retrying shortly")

            try:
                fresh = tuple(await self._provider.list_markets())
            except AppError as exc:
                return self._fallback(exc)

            self._list_state = _LoadedList(
                markets=fresh,
                refresh_at=time.monotonic() + self._ttl_secs,
            )
            return fresh

    def _fallback(self, exc: AppError) -> tuple[Market, ...]:
        if isinstance(self._list_state, _LoadedList):
            logger.warning("market list refresh failed; serving stale list: %s", exc)
            stale = self._list_state.markets
            self._list_state = _LoadedList(
                markets=stale,
                refresh_at=time.monotonic() + STALE_RETRY_AFTER_SECS,
            )
            return stale

        self._list_state = _FailedList(retry_at=time.monotonic() + COLD_RETRY_AFTER_SECS)
        raise exc
