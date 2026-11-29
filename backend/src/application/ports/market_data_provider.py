"""Port for an external market data source (e.g. Coinbase Exchange)."""

from datetime import datetime
from typing import Protocol

from domain.entities.market import Candle, Market, MarketStats
from domain.value_objects.interval import Interval
from domain.value_objects.product_id import ProductId


class MarketDataProvider(Protocol):
    """Contract for fetching markets, historical candles, and 24h statistics."""

    async def list_markets(self) -> list[Market]:
        """Return every currently tradable market; raises UpstreamError on failure."""
        ...

    async def get_candles(
        self,
        product: ProductId,
        interval: Interval,
        end: datetime | None,
    ) -> list[Candle]:
        """Return candles oldest first, ending at `end` (or now when None)."""
        ...

    async def get_stats(self, product: ProductId) -> MarketStats:
        """Return rolling 24h statistics for `product`."""
        ...
