"""APScheduler wrapper managing periodic background job execution."""

from datetime import UTC, datetime

from apscheduler.job import Job
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.interval import IntervalTrigger
from apscheduler.util import undefined

from background_service.jobs.sync_candles_job import SyncCandlesJob

SYNC_CANDLES_JOB_ID = "sync_candles"


class BackgroundScheduler:
    """Schedules `SyncCandlesJob` on an `AsyncIOScheduler` with overlap protection."""

    def __init__(
        self,
        sync_candles_job: SyncCandlesJob,
        *,
        interval_secs: float,
        run_immediately: bool = True,
    ) -> None:
        self._sync_candles_job = sync_candles_job
        self._interval_secs = interval_secs
        self._run_immediately = run_immediately
        self._scheduler = AsyncIOScheduler(timezone=UTC)

    def start(self) -> None:
        """Register the candle sync job and start APScheduler; idempotent when running."""

        if self._scheduler.running:
            return
        next_run_time = datetime.now(UTC) if self._run_immediately else undefined
        self._scheduler.add_job(
            self._sync_candles_job.run,
            trigger=IntervalTrigger(seconds=self._interval_secs, timezone=UTC),
            id=SYNC_CANDLES_JOB_ID,
            replace_existing=True,
            max_instances=1,
            coalesce=True,
            misfire_grace_time=max(1, int(self._interval_secs)),
            next_run_time=next_run_time,
        )
        self._scheduler.start()

    def get_job(self, job_id: str = SYNC_CANDLES_JOB_ID) -> Job | None:
        """Return the registered APScheduler job by id, or None if absent."""
        return self._scheduler.get_job(job_id)

    async def shutdown(self, *, wait: bool = True) -> None:
        """Shut down APScheduler cleanly if currently running."""

        if self._scheduler.running:
            self._scheduler.shutdown(wait=wait)
