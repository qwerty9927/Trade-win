"""Integration tests for the candle and collector-state repositories against real MongoDB.

Run with: `MONGODB_TEST_URL=mongodb://localhost:27017 pytest -m integration`
"""

from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest
from bson.decimal128 import Decimal128

from conftest import mongo_test_database
from domain.entities.market import Candle
from domain.entities.watchlist import NewWatchlist
from domain.value_objects.interval import Interval
from domain.value_objects.product_id import ProductId
from infrastructure.repositories.candle_repository_impl import (
    CANDLE_COLLECTION,
    MongoCandleRepository,
)
from infrastructure.repositories.collector_state_repository_impl import (
    MongoCollectorStateRepository,
)
from infrastructure.repositories.watchlist_repository_impl import MongoWatchlistRepository

pytestmark = pytest.mark.integration

BTC = ProductId.parse("BTC-USD")
T0 = datetime(2026, 11, 29, 12, 0, tzinfo=UTC)


async def test_upsert_replaces_by_market_interval_and_minute() -> None:
    async with mongo_test_database() as db:
        repo = MongoCandleRepository(db)

        await repo.upsert_many(BTC, Interval.M1, [_candle(0, "1"), _candle(1, "2")])
        await repo.upsert_many(BTC, Interval.M1, [_candle(1, "3"), _candle(2, "4")])
        await repo.upsert_many(BTC, Interval.M1, [])

        docs = (
            await db.get_collection(CANDLE_COLLECTION).find({}, {"_id": 0}).sort("time").to_list()
        )
        assert [doc["close"] for doc in docs] == [Decimal128("1"), Decimal128("3"), Decimal128("4")]
        assert docs[0]["product_id"] == "BTC-USD"
        assert docs[0]["interval"] == "1m"
        assert docs[0]["volume"] == Decimal128("0.00000004")
        assert docs[0]["time"] == T0


async def test_find_range_rolls_stored_minutes_up_within_the_window() -> None:
    async with mongo_test_database() as db:
        repo = MongoCandleRepository(db)
        await repo.upsert_many(
            BTC,
            Interval.M1,
            [_candle(0, "1"), _candle(3, "2"), _candle(5, "3"), _candle(9, "4"), _candle(10, "5")],
        )
        await repo.upsert_many(ProductId.parse("ETH-USD"), Interval.M1, [_candle(1, "9")])

        found = await repo.find_range(
            BTC, Interval.M5, T0 + timedelta(minutes=1), T0 + timedelta(minutes=9)
        )

        assert [(c.time, c.close, c.volume) for c in found] == [
            (T0, Decimal("2"), Decimal("0.00000004")),
            (T0 + timedelta(minutes=5), Decimal("4"), Decimal("0.00000008")),
        ]
        assert found[0].open == Decimal("59162.9")
        assert found[0].high == Decimal("59200")


async def test_find_range_returns_minutes_as_stored() -> None:
    async with mongo_test_database() as db:
        repo = MongoCandleRepository(db)
        await repo.upsert_many(BTC, Interval.M1, [_candle(1, "2"), _candle(0, "1")])

        found = await repo.find_range(BTC, Interval.M1, T0, T0 + timedelta(minutes=1))

        assert found == [_candle(0, "1"), _candle(1, "2")]


async def test_earliest_time_is_the_oldest_stored_minute() -> None:
    async with mongo_test_database() as db:
        repo = MongoCandleRepository(db)

        assert await repo.earliest_time(BTC) is None
        await repo.upsert_many(BTC, Interval.M1, [_candle(7, "1"), _candle(2, "1")])

        assert await repo.earliest_time(BTC) == T0 + timedelta(minutes=2)


async def test_collector_state_round_trip() -> None:
    async with mongo_test_database() as db:
        state = MongoCollectorStateRepository(db)

        assert await state.get(BTC) is None
        await state.set(BTC, T0)
        await state.set(BTC, T0 + timedelta(minutes=5))

        assert await state.get(BTC) == T0 + timedelta(minutes=5)


async def test_distinct_symbols_across_watchlists() -> None:
    async with mongo_test_database() as db:
        repo = MongoWatchlistRepository(db)
        await repo.create(NewWatchlist(name="A", symbols=["ETH-USD", "BTC-USD"]))
        await repo.create(NewWatchlist(name="B", symbols=["BTC-USD"]))
        await repo.create(NewWatchlist(name="C", symbols=[]))

        assert await repo.distinct_symbols() == ["BTC-USD", "ETH-USD"]


def _candle(minute: int, close: str) -> Candle:
    return Candle(
        time=T0 + timedelta(minutes=minute),
        open=Decimal("59162.9"),
        high=Decimal("59200"),
        low=Decimal("59100.01"),
        close=Decimal(close),
        volume=Decimal("0.00000004"),
    )
