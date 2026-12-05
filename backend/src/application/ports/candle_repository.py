"""Persistence port for stored candles."""

from collections.abc import Sequence
from datetime import datetime
from typing import Protocol

from domain.entities.market import Candle
from domain.value_objects.interval import Interval
from domain.value_objects.product_id import ProductId


class CandleRepository(Protocol):
    """Contract for storing 1m OHLCV candles and reading them back as chart intervals."""

    async def upsert_many(
        self, product: ProductId, interval: Interval, candles: Sequence[Candle]
    ) -> None:
        """Insert or replace each candle by `(product, interval, time)`; raises DatabaseError."""
        ...

    async def find_range(
        self, product: ProductId, interval: Interval, start: datetime, end: datetime
    ) -> list[Candle]:
        """Roll stored 1m candles with `start <= time <= end` up into `interval` buckets.

        Returns them oldest first; raises DatabaseError.
        """
        ...

    async def earliest_time(self, product: ProductId) -> datetime | None:
        """Return the oldest stored 1m candle time, or None when none is stored."""
        ...
