"""Persistence port for stored candles."""

from collections.abc import Sequence
from typing import Protocol

from domain.entities.market import Candle
from domain.value_objects.interval import Interval
from domain.value_objects.product_id import ProductId


class CandleRepository(Protocol):
    """Contract for storing OHLCV candles, one per market, interval and bucket time."""

    async def upsert_many(
        self, product: ProductId, interval: Interval, candles: Sequence[Candle]
    ) -> None:
        """Insert or replace each candle by `(product, interval, time)`; raises DatabaseError."""
        ...
