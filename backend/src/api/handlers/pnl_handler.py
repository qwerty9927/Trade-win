"""Thin HTTP layer for per-product P&L over the trade journal. Not tax advice."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query

from api.dto.fill import NOT_TAX_ADVICE, PnlQuery, PnlRead
from api.state import get_pnl_service
from application.services.pnl_service import PnlService
from domain.value_objects.product_id import ProductId
from shared.response import ApiResponse

_PnlQueryDep = Annotated[PnlQuery, Query()]
_PnlServiceDep = Annotated[PnlService, Depends(get_pnl_service)]

router = APIRouter(prefix="/pnl", tags=["trade journal"])


@router.get(
    "/{product_id}",
    response_model=ApiResponse[PnlRead],
    description=(
        "Realized and unrealized P&L for one product from your recorded fills. "
        "`method`: `fifo` (oldest lots sold first) or `average` (running average cost). "
        "`fee_mode`: `in_basis` (fees added to cost basis, Coinbase consumer style) or "
        "`realized` (fees booked as realized P&L, Kraken style). Pass `market_price` to get "
        "unrealized P&L. Returns 409 if the fills sell more than was bought. "
        f"{NOT_TAX_ADVICE}"
    ),
)
async def get_pnl(
    product_id: str,
    query: _PnlQueryDep,
    service: _PnlServiceDep,
) -> ApiResponse[PnlRead]:
    """Return the P&L summary for `product_id`."""
    product = ProductId.parse(product_id)
    method, fee_mode, market_price = query.to_domain()
    summary = await service.summary(product, method, fee_mode, market_price)
    return ApiResponse.ok(PnlRead.from_domain(summary))
