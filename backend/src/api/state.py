"""Shared application state and FastAPI dependency providers."""

from dataclasses import dataclass
from typing import Annotated, cast

from fastapi import Depends
from starlette.requests import HTTPConnection

from application.ports.database_health import DatabaseHealth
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
from application.use_cases.record_fill import RecordFill
from application.use_cases.record_futures_fill import RecordFuturesFill
from application.use_cases.update_futures_fill import UpdateFuturesFill


@dataclass(slots=True)
class AppState:
    """Dependency container attached to FastAPI `app.state.container`."""

    live: LiveMarketHub
    markets: MarketService
    watchlists: WatchlistService
    create_watchlist: CreateWatchlist
    drawings: DrawingService
    create_drawing: CreateDrawing
    fills: FillService
    record_fill: RecordFill
    pnl: PnlService
    futures_fills: FuturesFillService
    record_futures_fill: RecordFuturesFill
    futures_position: FuturesPositionService
    update_futures_fill: UpdateFuturesFill
    database_health: DatabaseHealth


def get_state(connection: HTTPConnection) -> AppState:
    """Resolve the dependency container for an HTTP request or a WebSocket."""
    return cast(AppState, connection.app.state.container)


def get_live_hub(state: Annotated[AppState, Depends(get_state)]) -> LiveMarketHub:
    """Provide `LiveMarketHub` for the live market WebSocket."""
    return state.live


def get_market_service(state: Annotated[AppState, Depends(get_state)]) -> MarketService:
    """Provide `MarketService` for market endpoints."""
    return state.markets


def get_watchlist_service(state: Annotated[AppState, Depends(get_state)]) -> WatchlistService:
    """Provide `WatchlistService` for watchlist endpoints."""
    return state.watchlists


def get_create_watchlist(state: Annotated[AppState, Depends(get_state)]) -> CreateWatchlist:
    """Provide `CreateWatchlist` use case for POST `/watchlists`."""
    return state.create_watchlist


def get_drawing_service(state: Annotated[AppState, Depends(get_state)]) -> DrawingService:
    """Provide `DrawingService` for drawing endpoints."""
    return state.drawings


def get_create_drawing(state: Annotated[AppState, Depends(get_state)]) -> CreateDrawing:
    """Provide `CreateDrawing` use case for POST `/drawings`."""
    return state.create_drawing


def get_fill_service(state: Annotated[AppState, Depends(get_state)]) -> FillService:
    """Provide `FillService` for trade journal endpoints."""
    return state.fills


def get_record_fill(state: Annotated[AppState, Depends(get_state)]) -> RecordFill:
    """Provide `RecordFill` use case for POST `/fills`."""
    return state.record_fill


def get_pnl_service(state: Annotated[AppState, Depends(get_state)]) -> PnlService:
    """Provide `PnlService` for `/pnl` endpoints."""
    return state.pnl


def get_futures_fill_service(
    state: Annotated[AppState, Depends(get_state)],
) -> FuturesFillService:
    """Provide `FuturesFillService` for futures journal endpoints."""
    return state.futures_fills


def get_record_futures_fill(
    state: Annotated[AppState, Depends(get_state)],
) -> RecordFuturesFill:
    """Provide `RecordFuturesFill` use case for POST `/futures-fills`."""
    return state.record_futures_fill


def get_futures_position_service(
    state: Annotated[AppState, Depends(get_state)],
) -> FuturesPositionService:
    """Provide `FuturesPositionService` for `/futures-position` endpoints."""
    return state.futures_position


def get_update_futures_fill(
    state: Annotated[AppState, Depends(get_state)],
) -> UpdateFuturesFill:
    """Provide `UpdateFuturesFill` use case for PATCH `/futures-fills/{trade_id}`."""
    return state.update_futures_fill


def get_database_health(state: Annotated[AppState, Depends(get_state)]) -> DatabaseHealth:
    """Provide `DatabaseHealth` probe for `/health`."""
    return state.database_health
