"""Thin HTTP layer for futures journal fills; logic lives in the futures services."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, status

from api.dto.fill import FillListQuery
from api.dto.futures_fill import (
    NOT_SENT_TO_AN_EXCHANGE,
    FuturesFillCreate,
    FuturesFillRead,
    FuturesFillUpdate,
)
from api.state import (
    get_futures_fill_service,
    get_record_futures_fill,
    get_update_futures_fill,
)
from application.services.futures_fill_service import FuturesFillService
from application.use_cases.record_futures_fill import RecordFuturesFill
from application.use_cases.update_futures_fill import UpdateFuturesFill
from domain.value_objects.trade import TradeId
from shared.response import ApiResponse, PageMeta

_FillListQueryDep = Annotated[FillListQuery, Query()]
_FuturesFillServiceDep = Annotated[FuturesFillService, Depends(get_futures_fill_service)]
_RecordFuturesFillDep = Annotated[RecordFuturesFill, Depends(get_record_futures_fill)]
_UpdateFuturesFillDep = Annotated[UpdateFuturesFill, Depends(get_update_futures_fill)]

router = APIRouter(prefix="/futures-fills", tags=["futures journal"])


@router.get("", response_model=ApiResponse[list[FuturesFillRead]])
async def list_futures_fills(
    query: _FillListQueryDep,
    service: _FuturesFillServiceDep,
) -> ApiResponse[list[FuturesFillRead]]:
    """List recorded futures fills, newest trade time first, optionally for one `product_id`."""
    product_id, pagination = query.to_domain()
    items, total = await service.list_page(product_id, pagination)
    meta = PageMeta(total=total, page=pagination.page, limit=pagination.limit)
    return ApiResponse.ok_with_meta([FuturesFillRead.from_domain(item) for item in items], meta)


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    response_model=ApiResponse[FuturesFillRead],
    description=(
        "Record one of your own USDⓈ-M futures fills with its leverage (1-125) and, "
        "optionally, the take profit and stop loss you planned (both or neither). A `BUY` adds "
        "to a long or reduces a short; a `SELL` does the opposite. `trade_id` is unique: "
        "sending the same trade again returns 200 with the stored fill, and different data "
        "under a taken `trade_id` returns 409. A `REVERSAL` cancels `original_trade_id`; a "
        f"`CORRECTION` replaces its side, price, size and commission. {NOT_SENT_TO_AN_EXCHANGE}"
    ),
)
async def record_futures_fill(
    payload: FuturesFillCreate,
    use_case: _RecordFuturesFillDep,
    response: Response,
) -> ApiResponse[FuturesFillRead]:
    """Record a futures fill idempotently by `trade_id`."""
    recorded = await use_case.execute(payload.to_domain())

    if not recorded.created:
        response.status_code = status.HTTP_200_OK
    return ApiResponse.ok(FuturesFillRead.from_domain(recorded.fill))


@router.get("/{trade_id}", response_model=ApiResponse[FuturesFillRead])
async def get_futures_fill(
    trade_id: str,
    service: _FuturesFillServiceDep,
) -> ApiResponse[FuturesFillRead]:
    """Fetch one recorded futures fill by its trade id."""
    fill = await service.get(TradeId.parse(trade_id))
    return ApiResponse.ok(FuturesFillRead.from_domain(fill))


@router.patch(
    "/{trade_id}",
    response_model=ApiResponse[FuturesFillRead],
    description=(
        "Edit a fill's take profit / stop loss (both, or `clear_exit_levels`) and whether "
        "its position box shows on the chart. Trade data (side, price, size, leverage) "
        "never changes; REVERSAL and CORRECTION entries can't be edited."
    ),
)
async def update_futures_fill(
    trade_id: str,
    payload: FuturesFillUpdate,
    use_case: _UpdateFuturesFillDep,
) -> ApiResponse[FuturesFillRead]:
    """Update a futures fill's display settings."""
    fill = await use_case.execute(TradeId.parse(trade_id), payload.to_domain())
    return ApiResponse.ok(FuturesFillRead.from_domain(fill))
