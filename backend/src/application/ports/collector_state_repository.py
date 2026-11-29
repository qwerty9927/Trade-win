"""Persistence port for how far each market's candle history has been stored."""

from datetime import datetime
from typing import Protocol

from domain.value_objects.product_id import ProductId


class CollectorStateRepository(Protocol):
    """Contract for the per-market resume point of the candle collector."""

    async def get(self, product: ProductId) -> datetime | None:
        """Return the last stored minute for `product`, or None if never synced."""
        ...

    async def set(self, product: ProductId, synced_through: datetime) -> None:
        """Record that every minute up to `synced_through` has been stored."""
        ...
