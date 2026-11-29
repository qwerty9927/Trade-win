"""Application bootstrap: loads settings, wires lifespan dependencies, and runs Uvicorn."""

import logging
from collections.abc import AsyncIterator
from contextlib import AsyncExitStack, asynccontextmanager

import uvicorn
from dotenv import load_dotenv
from fastapi import FastAPI

from api.routes import create_app
from api.state import AppState
from application.services.live_market_hub import LiveMarketHub
from application.services.market_service import MarketService
from application.services.watchlist_service import WatchlistService
from application.use_cases.create_watchlist import CreateWatchlist
from config.settings import Settings
from infrastructure.database.mongo import (
    MongoHealth,
    create_client,
    get_database,
    try_ensure_indexes,
)
from infrastructure.external.coinbase.client import CoinbaseClient
from infrastructure.external.coinbase.feed import CoinbaseFeed
from infrastructure.repositories.watchlist_repository_impl import (
    MongoWatchlistRepository,
)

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
    _configure_logging(settings.log_level)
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
        indexes_ensured = await try_ensure_indexes(db)
        repository = MongoWatchlistRepository(db, indexes_ensured=indexes_ensured)
        fastapi_app.state.container = AppState(
            live=live,
            markets=MarketService(coinbase, settings.markets_cache_ttl),
            watchlists=WatchlistService(repository),
            create_watchlist=CreateWatchlist(repository),
            database_health=MongoHealth(db),
        )
        yield


def _configure_logging(level_name: str) -> None:
    level = logging.getLevelNamesMapping().get(level_name.upper(), logging.INFO)
    logging.basicConfig(
        level=level,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    )


app = create_production_app()

if __name__ == "__main__":
    run()
