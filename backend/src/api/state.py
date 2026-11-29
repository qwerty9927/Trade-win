"""Shared application state and FastAPI dependency providers."""

from dataclasses import dataclass
from typing import Annotated, cast

from fastapi import Depends, Request

from application.ports.database_health import DatabaseHealth
from application.services.market_service import MarketService
from application.services.watchlist_service import WatchlistService
from application.use_cases.create_watchlist import CreateWatchlist


@dataclass(slots=True)
class AppState:
    """Dependency container attached to FastAPI `app.state.container`."""

    markets: MarketService
    watchlists: WatchlistService
    create_watchlist: CreateWatchlist
    database_health: DatabaseHealth


def get_state(request: Request) -> AppState:
    """Resolve the application dependency container from the incoming request."""
    return cast(AppState, request.app.state.container)


def get_market_service(state: Annotated[AppState, Depends(get_state)]) -> MarketService:
    """Provide `MarketService` for market endpoints."""
    return state.markets


def get_watchlist_service(state: Annotated[AppState, Depends(get_state)]) -> WatchlistService:
    """Provide `WatchlistService` for watchlist endpoints."""
    return state.watchlists


def get_create_watchlist(state: Annotated[AppState, Depends(get_state)]) -> CreateWatchlist:
    """Provide `CreateWatchlist` use case for POST `/watchlists`."""
    return state.create_watchlist


def get_database_health(state: Annotated[AppState, Depends(get_state)]) -> DatabaseHealth:
    """Provide `DatabaseHealth` probe for `/health`."""
    return state.database_health
