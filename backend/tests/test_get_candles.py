"""Unit tests for `GetCandles`: stored history when it covers the page, provider otherwise."""

from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest

from application.services.market_service import MarketService
from application.use_cases.get_candles import GetCandles
from conftest import FakeMarketDataProvider, InMemoryCandleRepository, InMemoryCollectorState
from domain.entities.market import Candle
from domain.errors import NotFoundError
from domain.value_objects.interval import Interval
from domain.value_objects.product_id import ProductId

BTC = ProductId.parse("BTC-USD")
NOW = datetime(2026, 12, 1, 12, 0, 30, tzinfo=UTC)
MINUTE = timedelta(minutes=1)
LOOKBACK = timedelta(days=7)
# One 5m page is 300 buckets = 25 hours; store a little more than that.
STORED_SPAN = timedelta(hours=26)


class _CountingProvider(FakeMarketDataProvider):
    def __init__(self) -> None:
        super().__init__()
        self.candle_calls: list[tuple[Interval, datetime | None]] = []

    async def get_candles(
        self, product: ProductId, interval: Interval, end: datetime | None
    ) -> list[Candle]:
        self.candle_calls.append((interval, end))
        return await super().get_candles(product, interval, end)


class _Setup:
    def __init__(self) -> None:
        self.provider = _CountingProvider()
        self.candles = InMemoryCandleRepository()
        self.state = InMemoryCollectorState()
        self.use_case = GetCandles(
            MarketService(self.provider, ttl_secs=60.0),
            self.candles,
            self.state,
            self.provider,
            lookback=LOOKBACK,
            clock=lambda: NOW,
        )

    async def store_minutes(self, start: datetime, end: datetime) -> None:
        first = start.replace(second=0)
        count = int((end - first) / MINUTE) + 1
        minutes = [_minute(first + MINUTE * i) for i in range(count)]
        await self.candles.upsert_many(BTC, Interval.M1, minutes)
        await self.state.set(BTC, end)


async def test_latest_page_comes_from_the_provider() -> None:
    setup = _Setup()
    await setup.store_minutes(NOW - STORED_SPAN, NOW.replace(second=0))

    result = await setup.use_case.execute(BTC, Interval.M5, None)

    assert setup.provider.candle_calls == [(Interval.M5, None)]
    assert [c.close for c in result] == [Decimal("105"), Decimal("95.5")]


async def test_covered_history_page_is_rolled_up_from_stored_minutes() -> None:
    setup = _Setup()
    await setup.store_minutes(NOW - STORED_SPAN, NOW.replace(second=0))
    end = NOW - timedelta(minutes=30)

    result = await setup.use_case.execute(BTC, Interval.M5, end)

    assert setup.provider.candle_calls == []
    assert len(result) == 300
    assert result[-1].time == datetime(2026, 12, 1, 11, 30, tzinfo=UTC)
    assert result[-1].volume == Decimal("1")  # only the 11:30 minute is <= end
    assert result[0].volume == Decimal("5")


async def test_page_newer_than_the_synced_minute_falls_back_to_the_provider() -> None:
    setup = _Setup()
    synced = NOW - timedelta(minutes=10)
    await setup.store_minutes(NOW - STORED_SPAN, synced.replace(second=0))

    await setup.use_case.execute(BTC, Interval.M1, NOW - timedelta(minutes=5))

    assert len(setup.provider.candle_calls) == 1


async def test_page_older_than_stored_history_falls_back_to_the_provider() -> None:
    setup = _Setup()
    await setup.store_minutes(NOW - timedelta(hours=2), NOW.replace(second=0))

    await setup.use_case.execute(BTC, Interval.M5, NOW - timedelta(minutes=30))

    assert len(setup.provider.candle_calls) == 1


async def test_page_beyond_the_collector_lookback_falls_back_to_the_provider() -> None:
    setup = _Setup()
    await setup.store_minutes(NOW - timedelta(days=9), NOW.replace(second=0))

    await setup.use_case.execute(BTC, Interval.M1, NOW - timedelta(days=7, minutes=1))

    assert len(setup.provider.candle_calls) == 1


async def test_market_never_synced_falls_back_to_the_provider() -> None:
    setup = _Setup()

    await setup.use_case.execute(BTC, Interval.M1, NOW - timedelta(hours=1))

    assert len(setup.provider.candle_calls) == 1


async def test_database_error_falls_back_to_the_provider() -> None:
    setup = _Setup()
    await setup.store_minutes(NOW - STORED_SPAN, NOW.replace(second=0))
    setup.candles.failing = True

    result = await setup.use_case.execute(BTC, Interval.M5, NOW - timedelta(minutes=30))

    assert len(setup.provider.candle_calls) == 1
    assert len(result) == 2


async def test_unknown_market_is_not_found() -> None:
    setup = _Setup()

    with pytest.raises(NotFoundError):
        await setup.use_case.execute(ProductId.parse("DOGE-JPY"), Interval.M1, None)


def _minute(time: datetime) -> Candle:
    return Candle(
        time=time,
        open=Decimal("100"),
        high=Decimal("101"),
        low=Decimal("99"),
        close=Decimal("100.5"),
        volume=Decimal("1"),
    )
