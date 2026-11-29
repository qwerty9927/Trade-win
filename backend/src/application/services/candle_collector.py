"""Background task that keeps 1m candles stored for watchlist and viewed markets.

Every `interval_secs` it collects the markets being viewed live plus those named in any
watchlist, keeps the ones the provider actually lists, and syncs each in turn. A
failure on one market is logged and retried on the next pass; it never stops the loop.
"""

import asyncio
import logging
from collections.abc import Callable
from datetime import UTC, datetime

from application.ports.watchlist_repository import WatchlistRepository
from application.services.live_market_hub import LiveMarketHub
from application.services.market_service import MarketService
from application.use_cases.sync_candles import SyncCandles
from domain.entities.market import MarketQuery
from domain.errors import ValidationError
from domain.value_objects.product_id import ProductId
from shared.errors import AppError

logger = logging.getLogger(__name__)


class CandleCollector:
    """Owns one task that periodically syncs candles for the markets in demand."""

    def __init__(
        self,
        sync: SyncCandles,
        markets: MarketService,
        watchlists: WatchlistRepository,
        live: LiveMarketHub,
        *,
        interval_secs: float,
        max_products: int,
        clock: Callable[[], datetime] = lambda: datetime.now(UTC),
    ) -> None:
        self._sync = sync
        self._markets = markets
        self._watchlists = watchlists
        self._live = live
        self._interval_secs = interval_secs
        self._max_products = max_products
        self._clock = clock
        self._task: asyncio.Task[None] | None = None

    def start(self) -> None:
        """Start the background loop; calling it again while running does nothing."""
        if self._task is None or self._task.done():
            self._task = asyncio.get_running_loop().create_task(self._run())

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

    async def aclose(self) -> None:
        """Stop the loop and wait for it to finish."""
        task, self._task = self._task, None
        if task is not None:
            task.cancel()
            # gather() absorbs the task's own cancellation but still propagates ours.
            await asyncio.gather(task, return_exceptions=True)

    async def _run(self) -> None:
        while True:
            try:
                await self.run_once()
            except AppError as exc:
                logger.warning("candle collector pass skipped: %s", exc)
            except Exception:  # keep collecting whatever goes wrong in one pass
                logger.exception("candle collector pass failed")
            await asyncio.sleep(self._interval_secs)

    async def _products(self) -> tuple[ProductId, ...]:
        symbols = await self._watchlists.distinct_symbols()
        listed = {market.id for market in await self._markets.list_markets(MarketQuery())}
        # Markets on screen right now come first, so the cap never drops what a user watches.
        candidates = [*sorted(self._live.viewed_products()), *_parse_product_ids(symbols)]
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
