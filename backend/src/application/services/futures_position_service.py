"""Net USDⓈ-M futures position over the futures journal. Not investment advice."""

from application.ports.futures_fill_repository import FuturesFillRepository
from domain.constants.fill import MAX_FILLS_PER_PRODUCT
from domain.entities.futures_position import FuturesPosition
from domain.errors import ValidationError
from domain.services.futures_position import compute_futures_position
from domain.value_objects.product_id import ProductId


class FuturesPositionService:
    """Loads a product's futures fills and computes the net position."""

    def __init__(self, repository: FuturesFillRepository) -> None:
        self._repository = repository

    async def position(self, product_id: ProductId) -> FuturesPosition:
        """Return the net position; raises ValidationError past `MAX_FILLS_PER_PRODUCT`."""
        fills = await self._repository.list_for_product(product_id, MAX_FILLS_PER_PRODUCT + 1)

        if len(fills) > MAX_FILLS_PER_PRODUCT:
            raise ValidationError(
                f"product_id: more than {MAX_FILLS_PER_PRODUCT} fills; no position"
            )
        return compute_futures_position(product_id, fills)
