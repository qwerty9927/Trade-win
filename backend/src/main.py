"""Application bootstrap: loads settings, wires lifespan dependencies, and runs Uvicorn."""

from collections.abc import AsyncIterator
from contextlib import AsyncExitStack, asynccontextmanager
from datetime import timedelta

import uvicorn
from dotenv import load_dotenv
from fastapi import FastAPI

from api.routes import create_app
from api.state import AppState
from application.services.drawing_service import DrawingService
from application.services.fill_service import FillService
from application.services.futures_fill_service import FuturesFillService
from application.services.futures_position_service import FuturesPositionService
from application.services.live_market_hub import LiveMarketHub
from application.services.market_service import MarketService
from application.services.pnl_service import PnlService
from application.services.watchlist_service import WatchlistService
from application.use_cases.create_drawing import CreateDrawing
from application.use_cases.create_watchlist import CreateWatchlist
from application.use_cases.get_candles import GetCandles
from application.use_cases.record_fill import RecordFill
from application.use_cases.record_futures_fill import RecordFuturesFill
from config.settings import Settings
from infrastructure.database.mongo import (
    MongoHealth,
    create_client,
    get_database,
)
from infrastructure.external.coinbase.client import CoinbaseClient
from infrastructure.external.coinbase.feed import CoinbaseFeed
from infrastructure.repositories.candle_repository_impl import MongoCandleRepository
from infrastructure.repositories.collector_state_repository_impl import (
    MongoCollectorStateRepository,
)
from infrastructure.repositories.drawing_repository_impl import (
    MongoDrawingRepository,
)
from infrastructure.repositories.fill_repository_impl import MongoFillRepository
from infrastructure.repositories.futures_fill_repository_impl import (
    MongoFuturesFillRepository,
)
from infrastructure.repositories.watchlist_repository_impl import (
    MongoWatchlistRepository,
)
from shared.helpers import configure_logging

# Browsers only send close/ping frames on the live socket; cap anything larger.
WS_MAX_CLIENT_FRAME_BYTES = 4096


def create_production_app(settings: Settings | None = None) -> FastAPI:
    """Create the FastAPI app configured with the production lifespan."""

    if settings is None:
        load_dotenv()
        resolved = Settings.from_env()
    else:
        resolved = settings
    fastapi_app = create_app(None, resolved.cors_origins, lifespan=_app_lifespan)
    fastapi_app.state.settings = resolved
    return fastapi_app


def run() -> None:
    """Load environment configuration and serve the FastAPI app with Uvicorn."""
    settings: Settings = app.state.settings
    configure_logging(settings.log_level)
    uvicorn.run(
        app,
        host=settings.host,
        port=settings.port,
        log_level=settings.log_level.lower(),
        ws_max_size=WS_MAX_CLIENT_FRAME_BYTES,
    )


@asynccontextmanager
async def _app_lifespan(fastapi_app: FastAPI) -> AsyncIterator[None]:
    settings: Settings = fastapi_app.state.settings

    async with AsyncExitStack() as stack:
        mongo_client = create_client(settings)
        stack.push_async_callback(mongo_client.close)
        db = get_database(mongo_client, settings)
        coinbase = CoinbaseClient(settings.coinbase_rest_url, settings.market_data_timeout_secs)
        stack.push_async_callback(coinbase.aclose)
        feed = CoinbaseFeed(settings.coinbase_ws_url)
        stack.push_async_callback(feed.aclose)
        live = LiveMarketHub(
            feed,
            settings.live_max_viewers,
            max_viewers_per_client=settings.live_max_viewers_per_client,
        )
        stack.push_async_callback(live.aclose)
        repository = MongoWatchlistRepository(db)
        drawing_repository = MongoDrawingRepository(db)
        fill_repository = MongoFillRepository(db)
        futures_fill_repository = MongoFuturesFillRepository(db)
        markets = MarketService(coinbase, settings.markets_cache_ttl)
        fastapi_app.state.container = AppState(
            live=live,
            markets=markets,
            get_candles=GetCandles(
                markets,
                MongoCandleRepository(db),
                MongoCollectorStateRepository(db),
                coinbase,
                lookback=timedelta(days=settings.collector_lookback_days),
            ),
            watchlists=WatchlistService(repository),
            create_watchlist=CreateWatchlist(repository),
            drawings=DrawingService(drawing_repository),
            create_drawing=CreateDrawing(drawing_repository),
            fills=FillService(fill_repository),
            record_fill=RecordFill(fill_repository),
            pnl=PnlService(fill_repository),
            futures_fills=FuturesFillService(futures_fill_repository),
            record_futures_fill=RecordFuturesFill(futures_fill_repository),
            futures_position=FuturesPositionService(futures_fill_repository),
            database_health=MongoHealth(db),
        )
        yield


app = create_production_app()

if __name__ == "__main__":
    run()
