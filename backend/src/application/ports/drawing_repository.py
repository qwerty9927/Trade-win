"""Persistence port for chart drawings."""

from typing import Protocol

from domain.entities.drawing import Drawing, DrawingChanges, NewDrawing
from domain.value_objects.interval import Interval
from domain.value_objects.product_id import ProductId


class DrawingRepository(Protocol):
    """Contract for storing and querying chart drawing aggregates."""

    async def list_for_product(
        self,
        product_id: ProductId,
        interval: Interval | None,
        skip: int,
        limit: int,
    ) -> tuple[list[Drawing], int]:
        """Return `(items, total)` for `product_id` ordered newest first."""
        ...

    async def get(self, drawing_id: str) -> Drawing | None:
        """Return the matching drawing, or None if not found."""
        ...

    async def create(self, new: NewDrawing) -> Drawing:
        """Persist a new drawing."""
        ...

    async def update(self, drawing_id: str, changes: DrawingChanges) -> Drawing | None:
        """Apply partial changes; returns None if not found."""
        ...

    async def delete(self, drawing_id: str) -> bool:
        """Delete a drawing; return True when a record was removed."""
        ...

    async def delete_for_product(self, product_id: ProductId) -> int:
        """Delete all drawings for `product_id`; return the number of deleted records."""
        ...

    async def set_visibility_for_product(self, product_id: ProductId, visible: bool) -> int:
        """Set `visible` for all drawings of `product_id`; return the modified count."""
        ...
