"""Drawing business logic depending only on the repository port."""

from application.ports.drawing_repository import DrawingRepository
from domain.entities.drawing import Drawing, DrawingChanges
from domain.errors import NotFoundError
from domain.value_objects.interval import Interval
from domain.value_objects.product_id import ProductId
from shared.pagination import Pagination


class DrawingService:
    """Orchestrates drawing queries, updates, and deletion."""

    def __init__(self, repository: DrawingRepository) -> None:
        self._repository = repository

    async def list_for_product(
        self,
        product_id: ProductId,
        interval: Interval | None,
        pagination: Pagination,
    ) -> tuple[list[Drawing], int]:
        """Return one page of drawings for a product and the total count."""
        return await self._repository.list_for_product(
            product_id,
            interval,
            pagination.skip(),
            pagination.limit,
        )

    async def get(self, drawing_id: str) -> Drawing:
        """Fetch a drawing by id or raise NotFoundError."""
        drawing = await self._repository.get(drawing_id)

        if drawing is None:
            raise NotFoundError.drawing_not_found(drawing_id)
        return drawing

    async def update(self, drawing_id: str, changes: DrawingChanges) -> Drawing:
        """Apply partial updates, returning the existing drawing if changes are empty."""

        if changes.is_empty():
            return await self.get(drawing_id)
        updated = await self._repository.update(drawing_id, changes)

        if updated is None:
            raise NotFoundError.drawing_not_found(drawing_id)
        return updated

    async def delete(self, drawing_id: str) -> None:
        """Delete a drawing or raise NotFoundError if absent."""
        deleted = await self._repository.delete(drawing_id)

        if not deleted:
            raise NotFoundError.drawing_not_found(drawing_id)

    async def delete_for_product(self, product_id: ProductId) -> int:
        """Delete every drawing for `product_id` and return the removed count."""
        return await self._repository.delete_for_product(product_id)

    async def set_visibility_for_product(self, product_id: ProductId, visible: bool) -> int:
        """Set visibility for every drawing of `product_id` and return the modified count."""
        return await self._repository.set_visibility_for_product(product_id, visible)
