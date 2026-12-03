"""Persistence port for trade journal fills."""

from typing import Protocol

from domain.entities.fill import Fill, NewFill
from domain.value_objects.product_id import ProductId
from domain.value_objects.trade import TradeId


class FillRepository(Protocol):
    """Contract for storing fills keyed by their unique `trade_id`."""

    async def get(self, trade_id: TradeId) -> Fill | None:
        """Return the fill with `trade_id`, or None if not recorded."""
        ...

    async def insert(self, new: NewFill) -> Fill | None:
        """Persist `new`; return None (and store nothing) when its trade id already exists."""
        ...

    async def list_page(
        self, product_id: ProductId | None, skip: int, limit: int
    ) -> tuple[list[Fill], int]:
        """Return `(items, total)` newest trade time first, optionally for one product."""
        ...

    async def list_for_product(self, product_id: ProductId, limit: int) -> list[Fill]:
        """Return up to `limit` fills of `product_id`, oldest trade time first."""
        ...
