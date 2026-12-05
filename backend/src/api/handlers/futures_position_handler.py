"""Thin HTTP layer for the net futures position. Not investment advice."""

from typing import Annotated

from fastapi import APIRouter, Depends

from api.dto.futures_fill import NOT_INVESTMENT_ADVICE, FuturesPositionRead
from api.state import get_futures_position_service
from application.services.futures_position_service import FuturesPositionService
from domain.value_objects.product_id import ProductId
from shared.response import ApiResponse

_FuturesPositionServiceDep = Annotated[
    FuturesPositionService, Depends(get_futures_position_service)
]

router = APIRouter(prefix="/futures-position", tags=["futures journal"])


@router.get(
    "/{product_id}",
    response_model=ApiResponse[FuturesPositionRead],
    description=(
        "Net one-way USDⓈ-M futures position for one product from your recorded futures "
        "fills: side, size, average entry, leverage of the latest fill, realized P&L after "
        f"fees, and fees paid. {NOT_INVESTMENT_ADVICE}"
    ),
)
async def get_futures_position(
    product_id: str,
    service: _FuturesPositionServiceDep,
) -> ApiResponse[FuturesPositionRead]:
    """Return the net futures position for `product_id`."""
    position = await service.position(ProductId.parse(product_id))
    return ApiResponse.ok(FuturesPositionRead.from_domain(position))
