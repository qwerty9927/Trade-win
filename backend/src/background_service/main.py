"""Background worker bootstrap: wires dependencies and runs APScheduler."""

import asyncio
import logging
import signal
from contextlib import AsyncExitStack, suppress
from datetime import timedelta

from dotenv import load_dotenv

from application.services.candle_collector import CandleCollector
from application.services.market_service import MarketService
from application.use_cases.sync_candles import SyncCandles
from background_service.jobs.sync_candles_job import SyncCandlesJob
from background_service.scheduler import BackgroundScheduler
from config.settings import Settings
from infrastructure.database.mongo import create_client, get_database
from infrastructure.external.coinbase.client import CoinbaseClient
from infrastructure.repositories.candle_repository_impl import MongoCandleRepository
from infrastructure.repositories.collector_state_repository_impl import (
    MongoCollectorStateRepository,
)
from infrastructure.repositories.watchlist_repository_impl import (
    MongoWatchlistRepository,
)
from shared.helpers import configure_logging

logger = logging.getLogger(__name__)

# Each collector pass refetches this many recent minutes so late corrections are stored.
COLLECTOR_OVERLAP = timedelta(minutes=10)


async def serve_worker(
    settings: Settings | None = None,
    *,
    stop_event: asyncio.Event | None = None,
) -> None:
    """Start APScheduler with wired Mongo/Coinbase adapters until stopped."""

    if settings is None:
        load_dotenv()
        resolved = Settings.from_env()
    else:
        resolved = settings

    configure_logging(resolved.log_level)

    if not resolved.collector_enabled:
        logger.info("Candle collector is disabled (COLLECTOR_ENABLED=false); worker exiting")
        return

    shutdown_event = asyncio.Event() if stop_event is None else stop_event

    if stop_event is None:
        _install_signal_handlers(shutdown_event)

    async with AsyncExitStack() as stack:
        mongo_client = create_client(resolved)
        stack.push_async_callback(mongo_client.close)
        db = get_database(mongo_client, resolved)
        coinbase = CoinbaseClient(resolved.coinbase_rest_url, resolved.market_data_timeout_secs)
        stack.push_async_callback(coinbase.aclose)

        collector = CandleCollector(
            SyncCandles(
                coinbase,
                MongoCandleRepository(db),
                MongoCollectorStateRepository(db),
                overlap=COLLECTOR_OVERLAP,
                lookback=timedelta(days=resolved.collector_lookback_days),
            ),
            MarketService(coinbase, resolved.markets_cache_ttl),
            MongoWatchlistRepository(db),
            max_products=resolved.collector_max_products,
        )
        scheduler = BackgroundScheduler(
            SyncCandlesJob(collector),
            interval_secs=float(resolved.collector_interval_secs),
        )
        scheduler.start()
        stack.push_async_callback(scheduler.shutdown)
        await shutdown_event.wait()


def run() -> None:
    """Run the background worker process."""

    with suppress(KeyboardInterrupt):
        asyncio.run(serve_worker())


def _install_signal_handlers(stop_event: asyncio.Event) -> None:
    loop = asyncio.get_running_loop()

    for sig in (signal.SIGINT, signal.SIGTERM):
        with suppress(NotImplementedError):
            loop.add_signal_handler(sig, stop_event.set)


if __name__ == "__main__":
    run()
