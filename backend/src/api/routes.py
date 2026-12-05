"""Router assembly: endpoints, exception handlers, and middleware layers."""

from collections.abc import Sequence

from fastapi import FastAPI
from starlette.types import Lifespan

from api.error_response import (
    UnhandledErrorMiddleware,
    register_exception_handlers,
)
from api.handlers import (
    drawing_handler,
    fill_handler,
    futures_fill_handler,
    futures_position_handler,
    health_handler,
    live_handler,
    market_handler,
    pnl_handler,
    watchlist_handler,
)
from api.middleware.body_limit import MaxBodySizeMiddleware
from api.middleware.cors import configure_cors
from api.state import AppState
from config.settings import API_PREFIX


def create_app(
    state: AppState | None,
    cors_origins: Sequence[str],
    *,
    lifespan: Lifespan[FastAPI] | None = None,
) -> FastAPI:
    """Build the FastAPI application. Pure when `state` is supplied so tests need no I/O."""
    app = FastAPI(title="Trade-win API", version="0.1.0", lifespan=lifespan)

    if state is not None:
        app.state.container = state
    # The live WebSocket checks `Origin` itself: CORS does not cover WebSocket handshakes.
    app.state.allowed_origins = frozenset(cors_origins)

    register_exception_handlers(app)
    # Middleware wraps in reverse order of registration, so CORS runs outermost.
    app.add_middleware(MaxBodySizeMiddleware)
    app.add_middleware(UnhandledErrorMiddleware)
    configure_cors(app, cors_origins)

    app.include_router(health_handler.router, prefix=API_PREFIX)
    app.include_router(market_handler.router, prefix=API_PREFIX)
    app.include_router(live_handler.router, prefix=API_PREFIX)
    app.include_router(watchlist_handler.router, prefix=API_PREFIX)
    app.include_router(drawing_handler.router, prefix=API_PREFIX)
    app.include_router(fill_handler.router, prefix=API_PREFIX)
    app.include_router(pnl_handler.router, prefix=API_PREFIX)
    app.include_router(futures_fill_handler.router, prefix=API_PREFIX)
    app.include_router(futures_position_handler.router, prefix=API_PREFIX)
    return app
