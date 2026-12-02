"""Unit and integration tests for `MongoDrawingRepository`."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from decimal import Decimal
from typing import cast

import pytest
from bson import ObjectId
from bson.decimal128 import Decimal128
from pymongo.asynchronous.database import AsyncDatabase

from conftest import mongo_test_database
from domain.entities.drawing import (
    DrawingAnchor,
    DrawingChanges,
    DrawingStyle,
    NewDrawing,
)
from domain.value_objects.drawing_tool import DrawingLineStyle, DrawingTool
from domain.value_objects.interval import Interval
from domain.value_objects.product_id import ProductId
from infrastructure.repositories.drawing_repository_impl import MongoDrawingRepository
from shared.errors import DatabaseError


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


async def test_corrupt_drawing_document_raises_database_error() -> None:
    now = datetime.now(UTC)
    valid_style = {
        "color": "#2962ff",
        "line_width": 2,
        "line_style": "solid",
        "fill_color": None,
        "fill_opacity": None,
    }
    valid_anchors = [{"time": 1_700_000_000, "price": Decimal128("59000.12")}]
    corrupt_docs: list[dict[str, object]] = [
        {"_id": ObjectId(), "product_id": "BTC-USD"},
        {
            "_id": ObjectId(),
            "product_id": "BTC-USD",
            "tool": "trendline",
            "anchors": valid_anchors,
            "style": valid_style,
            "locked": False,
            "visible": True,
            "created_at": "bad",
            "updated_at": now,
        },
        {
            "_id": ObjectId(),
            "product_id": "BTC-USD",
            "tool": "trendline",
            "anchors": [{"time": 1_700_000_000, "price": 59000.12}],
            "style": valid_style,
            "locked": False,
            "visible": True,
            "created_at": now,
            "updated_at": now,
        },
        {
            "_id": ObjectId(),
            "product_id": "BTC-USD",
            "tool": "not_a_tool",
            "anchors": valid_anchors,
            "style": valid_style,
            "locked": False,
            "visible": True,
            "created_at": now,
            "updated_at": now,
        },
    ]
    oid_str = str(ObjectId())
    for doc in corrupt_docs:
        fake_db = cast(AsyncDatabase[dict[str, object]], _FakeDatabase(doc))
        repo = MongoDrawingRepository(fake_db)
        with pytest.raises(DatabaseError):
            await repo.get(oid_str)


@pytest.mark.integration
async def test_mongo_drawing_crud_and_decimal128_roundtrip() -> None:
    async with _with_repository() as repo:
        created = await repo.create(
            NewDrawing(
                product_id=ProductId.parse("BTC-USD"),
                interval=None,
                tool=DrawingTool.FIB_RETRACEMENT,
                anchors=[
                    DrawingAnchor(time=1_700_000_000, price=Decimal("59320.12345678")),
                    DrawingAnchor(time=1_700_003_600, price=Decimal("61250.87654321")),
                ],
                style=DrawingStyle(
                    color="#2962ff",
                    line_width=2,
                    line_style=DrawingLineStyle.SOLID,
                    fill_color="#2962ff",
                    fill_opacity=0.2,
                ),
                label="Fib swing",
            )
        )

        fetched = await repo.get(created.id)
        assert fetched == created
        assert fetched is not None
        assert fetched.anchors[0].price == Decimal("59320.12345678")

        items, total = await repo.list_for_product(ProductId.parse("BTC-USD"), Interval.H1, 0, 10)
        assert (len(items), total) == (1, 1)

        updated = await repo.update(created.id, DrawingChanges(locked=True, clear_label=True))
        assert updated is not None
        assert updated.locked is True
        assert updated.label is None

        assert await repo.delete(created.id) is True
        assert await repo.get(created.id) is None


@asynccontextmanager
async def _with_repository() -> AsyncIterator[MongoDrawingRepository]:
    async with mongo_test_database() as db:
        yield MongoDrawingRepository(db)
