"""Per-product P&L over the trade journal. Not tax advice."""

from decimal import Decimal

from application.ports.fill_repository import FillRepository
from domain.constants.fill import MAX_FILLS_PER_PRODUCT
from domain.entities.pnl import PnlSummary
from domain.errors import ValidationError
from domain.services.pnl_calculator import compute_pnl
from domain.value_objects.pnl_settings import CostBasisMethod, FeeMode
from domain.value_objects.product_id import ProductId


class PnlService:
    """Loads a product's fills and computes realized / unrealized P&L."""

    def __init__(self, repository: FillRepository) -> None:
        self._repository = repository

    async def summary(
        self,
        product_id: ProductId,
        method: CostBasisMethod,
        fee_mode: FeeMode,
        market_price: Decimal | None,
    ) -> PnlSummary:
        """Return the P&L summary; raises ConflictError if the fills oversell the position."""
        fills = await self._repository.list_for_product(product_id, MAX_FILLS_PER_PRODUCT + 1)

        if len(fills) > MAX_FILLS_PER_PRODUCT:
            raise ValidationError(
                f"product_id: more than {MAX_FILLS_PER_PRODUCT} fills; P&L is not available"
            )
        return compute_pnl(product_id, fills, method, fee_mode, market_price)
