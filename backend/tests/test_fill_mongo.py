"""Unit and integration tests for `MongoFillRepository`."""

from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import cast

import pytest
from bson.decimal128 import Decimal128
from pymongo.asynchronous.database import AsyncDatabase

from conftest import mongo_test_database
from domain.entities.fill import NewFill
from domain.value_objects.product_id import ProductId
from domain.value_objects.trade import TradeId, TradeSide, TradeType
from infrastructure.repositories.fill_repository_impl import MongoFillRepository
from shared.errors import DatabaseError

T0 = datetime(2026, 11, 1, 10, 0, 0, 123000, tzinfo=UTC)
BTC = ProductId.parse("BTC-USD")


class _FakeCollection:
    def __init__(self, doc: dict[str, object] | None) -> None:
        self._doc = doc

    async def find_one(self, _filter: dict[str, object]) -> dict[str, object] | None:
        return self._doc


class _FakeDatabase:
    def __init__(self, doc: dict[str, object] | None) -> None:
        self._collection = _FakeCollection(doc)

    def get_collection(self, _name: str) -> _FakeCollection:
        return self._collection


def _new(trade_id: str, minute: int, **overrides: object) -> NewFill:
    values: dict[str, object] = {
        "trade_id": TradeId(trade_id),
        "product_id": BTC,
        "side": TradeSide.BUY,
        "price": Decimal("60000.123456789"),
        "size": Decimal("0.00012345"),
        "commission": Decimal("0.0123"),
        "trade_time": T0 + timedelta(minutes=minute),
        "trade_type": TradeType.FILL,
        "original_trade_id": None,
    }
    return NewFill(**{**values, **overrides})  # type: ignore[arg-type]


@pytest.mark.parametrize(
    "doc",
    [
        {"_id": "t-1"},
        {
            "_id": "t-1",
            "product_id": "BTC-USD",
            "side": "BUY",
            "price": "1",
            "size": Decimal128("1"),
            "commission": Decimal128("0"),
            "trade_time": T0,
            "trade_type": "FILL",
            "created_at": T0,
        },
        {
            "_id": "t-1",
            "product_id": "BTC-USD",
            "side": "HOLD",
            "price": Decimal128("1"),
            "size": Decimal128("1"),
            "commission": Decimal128("0"),
            "trade_time": T0,
            "trade_type": "FILL",
            "created_at": T0,
        },
    ],
)
async def test_corrupt_fill_document_raises_database_error(doc: dict[str, object]) -> None:
    db = cast(AsyncDatabase[dict[str, object]], _FakeDatabase(doc))

    with pytest.raises(DatabaseError):
        await MongoFillRepository(db).get(TradeId("t-1"))


@pytest.mark.integration
async def test_mongo_fill_round_trip_and_duplicate_trade_id() -> None:
    async with mongo_test_database() as db:
        repository = MongoFillRepository(db)

        inserted = await repository.insert(_new("t-1", 0))
        duplicate = await repository.insert(_new("t-1", 5))
        stored = await repository.get(TradeId("t-1"))

        assert inserted is not None and stored is not None
        assert duplicate is None
        assert stored.same_trade_as(_new("t-1", 0))
        assert stored.price == Decimal("60000.123456789")
        assert isinstance(
            (await db.get_collection("fills").find_one({"_id": "t-1"}) or {})["price"],
            Decimal128,
        )


@pytest.mark.integration
async def test_mongo_fill_listing_orders() -> None:
    async with mongo_test_database() as db:
        repository = MongoFillRepository(db)
        await repository.insert(_new("b", 2))
        await repository.insert(_new("a", 1))
        await repository.insert(_new("e", 3, product_id=ProductId.parse("ETH-USD")))
        await repository.insert(
            _new("r", 4, trade_type=TradeType.REVERSAL, original_trade_id=TradeId("a"))
        )

        oldest_first = await repository.list_for_product(BTC, limit=10)
        page, total = await repository.list_page(None, skip=0, limit=2)

        assert [fill.trade_id.value for fill in oldest_first] == ["a", "b", "r"]
        assert oldest_first[2].original_trade_id == TradeId("a")
        assert [fill.trade_id.value for fill in page] == ["r", "e"]
        assert total == 4
