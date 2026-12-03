"""Thin HTTP layer for trade journal fills; logic lives in `FillService` and `RecordFill`."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, status

from api.dto.fill import NOT_TAX_ADVICE, FillCreate, FillListQuery, FillRead
from api.state import get_fill_service, get_record_fill
from application.services.fill_service import FillService
from application.use_cases.record_fill import RecordFill
from domain.value_objects.trade import TradeId
from shared.response import ApiResponse, PageMeta

_FillListQueryDep = Annotated[FillListQuery, Query()]
_FillServiceDep = Annotated[FillService, Depends(get_fill_service)]
_RecordFillDep = Annotated[RecordFill, Depends(get_record_fill)]

router = APIRouter(prefix="/fills", tags=["trade journal"])


@router.get("", response_model=ApiResponse[list[FillRead]])
async def list_fills(
    query: _FillListQueryDep,
    service: _FillServiceDep,
) -> ApiResponse[list[FillRead]]:
    """List recorded fills, newest trade time first, optionally for one `product_id`."""
    product_id, pagination = query.to_domain()
    items, total = await service.list_page(product_id, pagination)
    meta = PageMeta(total=total, page=pagination.page, limit=pagination.limit)
    return ApiResponse.ok_with_meta([FillRead.from_domain(item) for item in items], meta)


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    response_model=ApiResponse[FillRead],
    description=(
        "Record one of your own fills. `trade_id` is unique: sending the same trade again "
        "returns 200 with the stored fill, and different data under a taken `trade_id` "
        "returns 409. A `REVERSAL` cancels `original_trade_id`; a `CORRECTION` replaces its "
        f"side, price, size and commission. {NOT_TAX_ADVICE}"
    ),
)
async def record_fill(
    payload: FillCreate,
    use_case: _RecordFillDep,
    response: Response,
) -> ApiResponse[FillRead]:
    """Record a fill idempotently by `trade_id`."""
    recorded = await use_case.execute(payload.to_domain())

    if not recorded.created:
        response.status_code = status.HTTP_200_OK
    return ApiResponse.ok(FillRead.from_domain(recorded.fill))


@router.get("/{trade_id}", response_model=ApiResponse[FillRead])
async def get_fill(
    trade_id: str,
    service: _FillServiceDep,
) -> ApiResponse[FillRead]:
    """Fetch one recorded fill by its trade id."""
    fill = await service.get(TradeId.parse(trade_id))
    return ApiResponse.ok(FillRead.from_domain(fill))
