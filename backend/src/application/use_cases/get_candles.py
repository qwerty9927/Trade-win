"""Serve one page of chart candles, from stored history when it fully covers the page.

The candle collector stores 1m candles for markets in demand. A page is read from the
database only when every minute in it is known to be stored:

- the page starts at or after the oldest stored minute,
- the page ends before the minute the collector has synced through (that minute may
  still be open, so it is not trusted), and
- the page starts inside the collector lookback, the only span guaranteed to have no
  holes left by downtime longer than the lookback.

Anything else, including the latest page and any database failure, goes to the provider.
"""

import logging
from collections.abc import Callable
from datetime import UTC, datetime, timedelta

from application.ports.candle_repository import CandleRepository
from application.ports.collector_state_repository import CollectorStateRepository
from application.ports.market_data_provider import MarketDataProvider
from application.services.market_service import MarketService
from domain.constants.market import CANDLES_PER_PAGE
from domain.entities.market import Candle
from domain.services.candle_rollup import CandleWindow, candle_window
from domain.value_objects.interval import Interval
from domain.value_objects.product_id import ProductId
from shared.errors import DatabaseError
from shared.helpers import ensure_utc

logger = logging.getLogger(__name__)


class GetCandles:
    """Reads a chart page of candles, preferring the stored 1m history."""

    def __init__(
        self,
        markets: MarketService,
        candles: CandleRepository,
        state: CollectorStateRepository,
        provider: MarketDataProvider,
        *,
        lookback: timedelta,
        clock: Callable[[], datetime] = lambda: datetime.now(UTC),
    ) -> None:
        self._markets = markets
        self._candles = candles
        self._state = state
        self._provider = provider
        self._lookback = lookback
        self._clock = clock

    async def execute(
        self, product: ProductId, interval: Interval, end: datetime | None
    ) -> list[Candle]:
        """Return up to one page of candles oldest first, ending at `end` (or now).

        Raises NotFoundError for an unknown market and UpstreamError when the provider
        is needed and fails.
        """
        await self._markets.get(product)

        if end is not None:
            stored = await self._stored(product, interval, ensure_utc(end))

            if stored is not None:
                return stored
        return await self._provider.get_candles(product, interval, end)

    async def _stored(
        self, product: ProductId, interval: Interval, end: datetime
    ) -> list[Candle] | None:
        now = self._clock()
        window = candle_window(min(end, now), interval, CANDLES_PER_PAGE)

        try:
            if not await self._covers(product, window, now):
                return None
            return await self._candles.find_range(product, interval, window.start, window.end)
        except DatabaseError as exc:
            logger.warning("%s: stored candles unavailable, using provider: %s", product, exc)
            return None

    async def _covers(self, product: ProductId, window: CandleWindow, now: datetime) -> bool:
        if window.start < now - self._lookback:
            return False
        synced_through = await self._state.get(product)

        if synced_through is None or window.end >= synced_through:
            return False
        earliest = await self._candles.earliest_time(product)
        return earliest is not None and earliest <= window.start
