"""Trade journal fill queries depending only on the repository port."""

from application.ports.fill_repository import FillRepository
from domain.entities.fill import Fill
from domain.errors import NotFoundError
from domain.value_objects.product_id import ProductId
from domain.value_objects.trade import TradeId
from shared.pagination import Pagination


class FillService:
    """Lists and fetches recorded fills."""

    def __init__(self, repository: FillRepository) -> None:
        self._repository = repository

    async def list_page(
        self, product_id: ProductId | None, pagination: Pagination
    ) -> tuple[list[Fill], int]:
        """Return one page of fills (newest trade time first) and the total count."""
        return await self._repository.list_page(product_id, pagination.skip(), pagination.limit)

    async def get(self, trade_id: TradeId) -> Fill:
        """Fetch a fill by trade id or raise NotFoundError."""
        fill = await self._repository.get(trade_id)

        if fill is None:
            raise NotFoundError.fill_not_found(trade_id.value)
        return fill
