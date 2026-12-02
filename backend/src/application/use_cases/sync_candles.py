"""Bring one market's stored 1m candles up to date from the market data provider."""

import asyncio
import logging
from dataclasses import dataclass
from datetime import datetime, timedelta

from application.ports.candle_repository import CandleRepository
from application.ports.collector_state_repository import CollectorStateRepository
from application.ports.market_data_provider import MarketDataProvider
from domain.constants.candle_sync import CANDLES_PER_WINDOW, MINUTE
from domain.entities.market import Candle
from domain.services.candle_sync import plan_sync
from domain.value_objects.interval import Interval
from domain.value_objects.product_id import ProductId
from shared.helpers import format_utc_seconds

logger = logging.getLogger(__name__)

SYNC_INTERVAL = Interval.M1
# Spacing between provider requests so syncing never crowds out chart page loads.
DEFAULT_REQUEST_PAUSE_SECS = 0.5
# A long backfill (12 windows = 60 hours) is spread over several passes so no market waits.
DEFAULT_MAX_WINDOWS_PER_RUN = 12


@dataclass(frozen=True, slots=True)
class SyncResult:
    """What one sync did for one market."""

    product_id: ProductId
    requests: int
    stored: int
    skipped: tuple[datetime, datetime] | None


class SyncCandles:
    """Fetches the planned windows oldest first, storing each before moving the resume point."""

    def __init__(
        self,
        provider: MarketDataProvider,
        candles: CandleRepository,
        state: CollectorStateRepository,
        *,
        overlap: timedelta,
        lookback: timedelta,
        request_pause_secs: float = DEFAULT_REQUEST_PAUSE_SECS,
        max_windows_per_run: int = DEFAULT_MAX_WINDOWS_PER_RUN,
    ) -> None:
        self._provider = provider
        self._candles = candles
        self._state = state
        self._overlap = overlap
        self._lookback = lookback
        self._pause_secs = request_pause_secs
        self._max_windows = max_windows_per_run

    async def execute(self, product: ProductId, now: datetime) -> SyncResult:
        """Sync `product` up to `now`; raises UpstreamError or DatabaseError on failure.

        At most `max_windows_per_run` windows are fetched; the rest follow on the next run.
        The resume point only moves after a window is stored, so a failure part-way
        through keeps the progress made and the next run picks up from there.
        """
        synced_through = await self._state.get(product)
        plan = plan_sync(synced_through, now, overlap=self._overlap, lookback=self._lookback)

        if plan.skipped is not None:
            start, end = plan.skipped
            logger.warning(
                "%s: candles from %s to %s are older than the lookback and were not refilled",
                product,
                format_utc_seconds(start),
                format_utc_seconds(end),
            )

        windows = plan.window_ends[: self._max_windows]
        stored = 0

        for window_end in windows:
            await asyncio.sleep(self._pause_secs)
            fetched = await self._provider.get_candles(product, SYNC_INTERVAL, window_end)
            candles = _within_window(fetched, window_end)
            await self._candles.upsert_many(product, SYNC_INTERVAL, candles)
            await self._state.set(product, window_end)
            stored += len(candles)
        return SyncResult(
            product_id=product,
            requests=len(windows),
            stored=stored,
            skipped=plan.skipped,
        )


def _within_window(candles: list[Candle], window_end: datetime) -> list[Candle]:
    """Keep only candles the request asked for, so a bad response cannot write elsewhere."""
    window_start = window_end - MINUTE * (CANDLES_PER_WINDOW - 1)
    return [candle for candle in candles if window_start <= candle.time <= window_end]
