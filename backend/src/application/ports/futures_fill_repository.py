"""Persistence port for USDⓈ-M futures journal fills."""

from typing import Protocol

from domain.entities.futures_fill import FuturesFill, NewFuturesFill
from domain.value_objects.product_id import ProductId
from domain.value_objects.trade import TradeId


class FuturesFillRepository(Protocol):
    """Contract for storing futures fills keyed by their unique `trade_id`."""

    async def get(self, trade_id: TradeId) -> FuturesFill | None:
        """Return the futures fill with `trade_id`, or None if not recorded."""
        ...

    async def insert(self, new: NewFuturesFill) -> FuturesFill | None:
        """Persist `new`; return None (and store nothing) when its trade id already exists."""
        ...

    async def list_page(
        self, product_id: ProductId | None, skip: int, limit: int
    ) -> tuple[list[FuturesFill], int]:
        """Return `(items, total)` newest trade time first, optionally for one product."""
        ...

    async def list_for_product(self, product_id: ProductId, limit: int) -> list[FuturesFill]:
        """Return up to `limit` futures fills of `product_id`, oldest trade time first."""
        ...
