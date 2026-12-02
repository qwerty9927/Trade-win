"""Collects and syncs 1m candles for watchlist and viewed markets in one pass.

Each pass gathers the markets being viewed live (when provided) plus those named in any
watchlist, keeps the ones the provider actually lists, and syncs each in turn. A failure
on one market is logged and retried on the next pass; it never stops the others.
"""

import logging
from collections.abc import Callable, Iterable
from datetime import UTC, datetime

from application.ports.watchlist_repository import WatchlistRepository
from application.services.market_service import MarketService
from application.use_cases.sync_candles import SyncCandles
from domain.entities.market import MarketQuery
from domain.errors import ValidationError
from domain.value_objects.product_id import ProductId
from shared.errors import AppError

logger = logging.getLogger(__name__)


class CandleCollector:
    """Orchestrates one candle-sync pass for the markets in demand."""

    def __init__(
        self,
        sync: SyncCandles,
        markets: MarketService,
        watchlists: WatchlistRepository,
        *,
        max_products: int,
        viewed_products: Callable[[], Iterable[ProductId]] = tuple,
        clock: Callable[[], datetime] = lambda: datetime.now(UTC),
    ) -> None:
        self._sync = sync
        self._markets = markets
        self._watchlists = watchlists
        self._max_products = max_products
        self._viewed_products = viewed_products
        self._clock = clock

    async def run_once(self) -> tuple[ProductId, ...]:
        """Sync every market in demand once and return them in sync order.

        Raises AppError when the watchlists or the market catalogue cannot be read.
        """
        products = await self._products()

        for product in products:
            try:
                result = await self._sync.execute(product, self._clock())
            except AppError as exc:
                logger.warning("%s: candle sync failed, retrying next pass: %s", product, exc)
                continue
            except Exception:  # an unexpected bug on one market must not starve the others
                logger.exception("%s: candle sync failed unexpectedly", product)
                continue
            logger.debug(
                "%s: synced %d candles in %d requests", product, result.stored, result.requests
            )
        return products

    async def _products(self) -> tuple[ProductId, ...]:
        symbols = await self._watchlists.distinct_symbols()
        listed = {market.id for market in await self._markets.list_markets(MarketQuery())}
        # Markets on screen right now come first, so the cap never drops what a user watches.
        candidates = [*sorted(self._viewed_products()), *_parse_product_ids(symbols)]
        wanted = [product for product in dict.fromkeys(candidates) if product in listed]

        if len(wanted) > self._max_products:
            logger.warning(
                "%d markets in demand; collecting only the first %d",
                len(wanted),
                self._max_products,
            )
        return tuple(wanted[: self._max_products])


def _parse_product_ids(symbols: list[str]) -> list[ProductId]:
    parsed: list[ProductId] = []

    for symbol in symbols:
        try:
            parsed.append(ProductId.parse(symbol))
        except ValidationError:
            continue  # watchlists may hold symbols from other venues, e.g. `BITSTAMP:BTCUSD`
    return parsed
