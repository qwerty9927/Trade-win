"""APScheduler job that runs one 1m candle collection and upsert pass."""

import logging

from application.services.candle_collector import CandleCollector
from shared.errors import AppError

logger = logging.getLogger(__name__)


class SyncCandlesJob:
    """Executes `CandleCollector.run_once()` with per-run error isolation."""

    def __init__(self, collector: CandleCollector) -> None:
        self._collector = collector

    async def run(self) -> None:
        """Run one candle sync pass, logging failures so future ticks keep firing."""

        try:
            products = await self._collector.run_once()
        except AppError as exc:
            logger.warning("candle sync job skipped: %s", exc)
            return
        except Exception:  # keep the scheduled job alive on unexpected failures
            logger.exception("candle sync job failed unexpectedly")
            return
        logger.debug("candle sync job finished (%d markets)", len(products))
