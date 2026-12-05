"""Futures journal fill queries depending only on the repository port."""

from application.ports.futures_fill_repository import FuturesFillRepository
from domain.entities.futures_fill import FuturesFill
from domain.errors import NotFoundError
from domain.value_objects.product_id import ProductId
from domain.value_objects.trade import TradeId
from shared.pagination import Pagination


class FuturesFillService:
    """Lists and fetches recorded futures fills."""

    def __init__(self, repository: FuturesFillRepository) -> None:
        self._repository = repository

    async def list_page(
        self, product_id: ProductId | None, pagination: Pagination
    ) -> tuple[list[FuturesFill], int]:
        """Return one page of futures fills (newest trade time first) and the total count."""
        return await self._repository.list_page(product_id, pagination.skip(), pagination.limit)

    async def get(self, trade_id: TradeId) -> FuturesFill:
        """Fetch a futures fill by trade id or raise NotFoundError."""
        fill = await self._repository.get(trade_id)

        if fill is None:
            raise NotFoundError.fill_not_found(trade_id.value)
        return fill
