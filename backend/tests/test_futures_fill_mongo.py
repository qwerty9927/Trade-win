"""Unit and integration tests for `MongoFuturesFillRepository`."""

from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import cast

import pytest
from bson.decimal128 import Decimal128
from pymongo.asynchronous.database import AsyncDatabase

from conftest import mongo_test_database
from domain.entities.futures_fill import FuturesFillPatch, NewFuturesFill
from domain.value_objects.exit_levels import ExitLevels
from domain.value_objects.leverage import Leverage
from domain.value_objects.product_id import ProductId
from domain.value_objects.trade import TradeId, TradeSide, TradeType
from infrastructure.repositories.futures_fill_repository_impl import (
    FUTURES_FILL_COLLECTION,
    MongoFuturesFillRepository,
)
from shared.errors import DatabaseError

T0 = datetime(2026, 12, 1, 10, 0, 0, 123000, tzinfo=UTC)
BTC = ProductId.parse("BTC-USD")
_VALID_DOC: dict[str, object] = {
    "_id": "f-1",
    "product_id": "BTC-USD",
    "side": "BUY",
    "price": Decimal128("1"),
    "size": Decimal128("1"),
    "commission": Decimal128("0"),
    "leverage": 10,
    "trade_time": T0,
    "trade_type": "FILL",
    "original_trade_id": None,
    "created_at": T0,
}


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


def _new(trade_id: str, minute: int, **overrides: object) -> NewFuturesFill:
    values: dict[str, object] = {
        "trade_id": TradeId(trade_id),
        "product_id": BTC,
        "side": TradeSide.SELL,
        "price": Decimal("60000.123456789"),
        "size": Decimal("0.00012345"),
        "commission": Decimal("0.0123"),
        "leverage": Leverage(25),
        "trade_time": T0 + timedelta(minutes=minute),
        "trade_type": TradeType.FILL,
        "original_trade_id": None,
    }
    return NewFuturesFill(**{**values, **overrides})  # type: ignore[arg-type]


async def test_valid_document_maps_to_a_futures_fill() -> None:
    db = cast(AsyncDatabase[dict[str, object]], _FakeDatabase(dict(_VALID_DOC)))

    fill = await MongoFuturesFillRepository(db).get(TradeId("f-1"))

    assert fill is not None
    assert fill.leverage == Leverage(10)
    # Documents written before exit levels existed read as none, shown on the chart.
    assert fill.exit_levels is None
    assert fill.show_on_chart is True


@pytest.mark.parametrize(
    "overrides",
    [
        {"leverage": None},
        {"leverage": "10"},
        {"leverage": True},
        {"leverage": 0},
        {"side": "HOLD"},
        {"price": "1"},
        {"take_profit": Decimal128("2")},
        {"take_profit": Decimal128("2"), "stop_loss": "0.5"},
        {"show_on_chart": "yes"},
    ],
)
async def test_corrupt_futures_fill_document_raises_database_error(
    overrides: dict[str, object],
) -> None:
    db = cast(AsyncDatabase[dict[str, object]], _FakeDatabase({**_VALID_DOC, **overrides}))

    with pytest.raises(DatabaseError, match="corrupt"):
        await MongoFuturesFillRepository(db).get(TradeId("f-1"))


@pytest.mark.integration
async def test_mongo_futures_fill_round_trip_and_duplicate_trade_id() -> None:
    async with mongo_test_database() as db:
        repository = MongoFuturesFillRepository(db)

        inserted = await repository.insert(_new("f-1", 0))
        duplicate = await repository.insert(_new("f-1", 5))
        stored = await repository.get(TradeId("f-1"))

        assert inserted is not None and stored is not None
        assert duplicate is None
        assert stored.same_trade_as(_new("f-1", 0))
        raw = await db.get_collection(FUTURES_FILL_COLLECTION).find_one({"_id": "f-1"}) or {}
        assert isinstance(raw["price"], Decimal128)
        assert raw["leverage"] == 25


@pytest.mark.integration
async def test_mongo_futures_fill_listing_orders() -> None:
    async with mongo_test_database() as db:
        repository = MongoFuturesFillRepository(db)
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


@pytest.mark.integration
async def test_mongo_futures_fill_exit_levels_and_visibility_update() -> None:
    async with mongo_test_database() as db:
        repository = MongoFuturesFillRepository(db)
        levels = ExitLevels(Decimal("50000"), Decimal("70000"))
        await repository.insert(_new("f-1", 0, exit_levels=levels))

        hidden = await repository.update(TradeId("f-1"), FuturesFillPatch(show_on_chart=False))
        cleared = await repository.update(
            TradeId("f-1"), FuturesFillPatch(set_exit_levels=True, exit_levels=None)
        )
        missing = await repository.update(TradeId("nope"), FuturesFillPatch(show_on_chart=True))

        assert hidden is not None and hidden.exit_levels == levels
        assert hidden.show_on_chart is False
        assert cleared is not None and cleared.exit_levels is None
        assert missing is None
