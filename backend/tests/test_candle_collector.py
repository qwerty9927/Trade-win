"""`CandleCollector`: picks watchlist and viewed markets and syncs each one."""

import asyncio
from datetime import UTC, datetime, timedelta

from application.services.candle_collector import CandleCollector
from application.services.live_market_hub import LiveMarketHub
from application.services.market_service import MarketService
from application.use_cases.sync_candles import SyncCandles
from conftest import (
    FakeFeed,
    InMemoryCandleRepository,
    InMemoryCollectorState,
    InMemoryWatchlistRepository,
    ScriptedCandleProvider,
)
from domain.entities.watchlist import NewWatchlist
from domain.value_objects.product_id import ProductId
from shared.errors import DatabaseError

BTC = ProductId.parse("BTC-USD")
ETH = ProductId.parse("ETH-USD")
SOL = ProductId.parse("SOL-USD")
ETH_EUR = ProductId.parse("ETH-EUR")
NOW = datetime(2026, 11, 29, 12, 30, 45, tzinfo=UTC)


class _Rig:
    def __init__(
        self,
        *,
        max_products: int = 50,
        interval_secs: float = 60.0,
        failing_products: frozenset[ProductId] = frozenset(),
    ) -> None:
        self.provider = ScriptedCandleProvider(failing_products=failing_products)
        self.candles = InMemoryCandleRepository()
        self.state = InMemoryCollectorState()
        self.watchlists = InMemoryWatchlistRepository()
        self.hub = LiveMarketHub(FakeFeed(), max_viewers=10, linger_secs=0.0)
        sync = SyncCandles(
            self.provider,
            self.candles,
            self.state,
            overlap=timedelta(minutes=10),
            lookback=timedelta(days=7),
            request_pause_secs=0.0,
        )
        self.collector = CandleCollector(
            sync,
            MarketService(self.provider, ttl_secs=60.0),
            self.watchlists,
            self.hub,
            interval_secs=interval_secs,
            max_products=max_products,
            clock=lambda: NOW,
        )

    def synced_products(self) -> list[ProductId]:
        return [product for product, _, _ in self.provider.candle_calls]


async def test_syncs_valid_watchlist_markets_and_skips_the_rest() -> None:
    rig = _Rig()
    await rig.watchlists.create(
        NewWatchlist(name="Mixed", symbols=["BTC-USD", "BTCUSD", "BITSTAMP:BTCUSD", "DOGE-USD"])
    )
    await rig.watchlists.create(NewWatchlist(name="More", symbols=["ETH-USD", "BTC-USD"]))

    synced = await rig.collector.run_once()

    assert synced == (BTC, ETH)
    assert rig.synced_products() == [BTC, ETH]
    assert set(rig.state.synced) == {BTC, ETH}


async def test_includes_markets_being_viewed() -> None:
    rig = _Rig()
    await rig.watchlists.create(NewWatchlist(name="One", symbols=["BTC-USD"]))

    async with rig.hub.subscribe(SOL, "203.0.113.7"):
        synced = await rig.collector.run_once()
    await rig.hub.aclose()

    assert synced == (SOL, BTC)


async def test_caps_the_number_of_markets_viewed_first() -> None:
    rig = _Rig(max_products=2)
    await rig.watchlists.create(NewWatchlist(name="All", symbols=["SOL-USD", "ETH-EUR", "BTC-USD"]))

    async with rig.hub.subscribe(ETH, "203.0.113.7"):
        synced = await rig.collector.run_once()
    await rig.hub.aclose()

    assert synced == (ETH, BTC)


async def test_unexpected_error_on_one_market_does_not_starve_the_rest() -> None:
    rig = _Rig()
    await rig.watchlists.create(NewWatchlist(name="Two", symbols=["BTC-USD", "ETH-USD"]))
    original = rig.provider.get_candles

    async def broken_for_btc(product: ProductId, *args: object) -> object:
        if product == BTC:
            raise RuntimeError("bug")
        return await original(product, *args)  # type: ignore[arg-type]

    rig.provider.get_candles = broken_for_btc  # type: ignore[method-assign,assignment]

    await rig.collector.run_once()

    assert set(rig.state.synced) == {ETH}


async def test_aclose_cancels_an_in_flight_sync() -> None:
    rig = _Rig()
    await rig.watchlists.create(NewWatchlist(name="One", symbols=["BTC-USD"]))
    started = asyncio.Event()

    async def hang(*_args: object) -> object:
        started.set()
        await asyncio.Event().wait()
        raise AssertionError("unreachable")

    rig.provider.get_candles = hang  # type: ignore[method-assign,assignment]
    rig.collector.start()
    async with asyncio.timeout(1):
        await started.wait()
        await rig.collector.aclose()

    assert rig.state.synced == {}


async def test_one_failing_market_does_not_stop_the_others() -> None:
    rig = _Rig(failing_products=frozenset({BTC}))
    await rig.watchlists.create(NewWatchlist(name="Two", symbols=["BTC-USD", "ETH-USD"]))

    synced = await rig.collector.run_once()

    assert synced == (BTC, ETH)
    assert set(rig.state.synced) == {ETH}


async def test_background_loop_repeats_survives_errors_and_stops_cleanly() -> None:
    rig = _Rig(interval_secs=0.01)
    await rig.watchlists.create(NewWatchlist(name="One", symbols=["BTC-USD"]))
    original = rig.watchlists.distinct_symbols
    calls = 0

    async def down_at_first() -> list[str]:
        nonlocal calls
        calls += 1
        if calls == 1:
            raise DatabaseError("database down")
        return await original()

    rig.watchlists.distinct_symbols = down_at_first  # type: ignore[method-assign]

    rig.collector.start()
    rig.collector.start()  # idempotent
    async with asyncio.timeout(1):
        while not rig.state.synced:
            await asyncio.sleep(0.01)
    await rig.collector.aclose()
    await rig.collector.aclose()  # idempotent

    assert calls >= 2
    assert rig.state.synced[BTC] == NOW.replace(second=0)
