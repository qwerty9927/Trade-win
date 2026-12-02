"""Thin HTTP layer for watchlists; logic lives in `WatchlistService` and `CreateWatchlist`."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, status

from api.dto.watchlist import (
    PageQuery,
    WatchlistCreate,
    WatchlistRead,
    WatchlistUpdate,
)
from api.state import get_create_watchlist, get_watchlist_service
from application.services.watchlist_service import WatchlistService
from application.use_cases.create_watchlist import CreateWatchlist
from shared.response import ApiResponse, PageMeta

_PageQueryDep = Annotated[PageQuery, Query()]
_WatchlistServiceDep = Annotated[WatchlistService, Depends(get_watchlist_service)]
_CreateWatchlistDep = Annotated[CreateWatchlist, Depends(get_create_watchlist)]

router = APIRouter(prefix="/watchlists", tags=["watchlists"])


@router.get("", response_model=ApiResponse[list[WatchlistRead]])
async def list_watchlists(
    query: _PageQueryDep,
    service: _WatchlistServiceDep,
) -> ApiResponse[list[WatchlistRead]]:
    """Return a paginated list of watchlists ordered newest first."""
    pagination = query.to_domain()
    items, total = await service.list_page(pagination)
    meta = PageMeta(total=total, page=pagination.page, limit=pagination.limit)
    return ApiResponse.ok_with_meta(
        [WatchlistRead.from_domain(item) for item in items],
        meta,
    )


@router.post("", status_code=status.HTTP_201_CREATED, response_model=ApiResponse[WatchlistRead])
async def create_watchlist(
    payload: WatchlistCreate,
    use_case: _CreateWatchlistDep,
) -> ApiResponse[WatchlistRead]:
    """Create a new watchlist."""
    created = await use_case.execute(payload.to_domain())
    return ApiResponse.ok(WatchlistRead.from_domain(created))


@router.get("/{watchlist_id}", response_model=ApiResponse[WatchlistRead])
async def get_watchlist(
    watchlist_id: str,
    service: _WatchlistServiceDep,
) -> ApiResponse[WatchlistRead]:
    """Fetch a single watchlist by id."""
    watchlist = await service.get(watchlist_id)
    return ApiResponse.ok(WatchlistRead.from_domain(watchlist))


@router.patch("/{watchlist_id}", response_model=ApiResponse[WatchlistRead])
async def update_watchlist(
    watchlist_id: str,
    payload: WatchlistUpdate,
    service: _WatchlistServiceDep,
) -> ApiResponse[WatchlistRead]:
    """Partially update a watchlist."""
    updated = await service.update(watchlist_id, payload.to_domain())
    return ApiResponse.ok(WatchlistRead.from_domain(updated))


@router.delete("/{watchlist_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_watchlist(
    watchlist_id: str,
    service: _WatchlistServiceDep,
) -> Response:
    """Delete a watchlist."""
    await service.delete(watchlist_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
