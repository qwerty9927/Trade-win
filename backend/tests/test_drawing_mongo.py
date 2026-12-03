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


class _RecordingCursor:
    def sort(self, _keys: object) -> "_RecordingCursor":
        return self

    def skip(self, _count: int) -> "_RecordingCursor":
        return self

    def limit(self, _count: int) -> "_RecordingCursor":
        return self

    async def to_list(self, length: int) -> list[dict[str, object]]:
        return []


class _RecordingCollection:
    def __init__(self) -> None:
        self.filters: list[dict[str, object]] = []

    def find(self, query: dict[str, object]) -> _RecordingCursor:
        self.filters.append(query)
        return _RecordingCursor()

    async def count_documents(self, query: dict[str, object]) -> int:
        self.filters.append(query)
        return 0

    async def find_one(self, query: dict[str, object]) -> None:
        self.filters.append(query)

    async def find_one_and_update(
        self, query: dict[str, object], *_args: object, **_kw: object
    ) -> None:
        self.filters.append(query)

    async def update_many(self, query: dict[str, object], *_args: object, **_kw: object) -> object:
        self.filters.append(query)

        class _Result:
            modified_count = 0

        return _Result()


class _RecordingDatabase:
    def __init__(self) -> None:
        self.collection = _RecordingCollection()

    def get_collection(self, _name: str) -> _RecordingCollection:
        return self.collection


async def test_reads_only_match_drawings_with_supported_tools() -> None:
    fake_db = _RecordingDatabase()
    repo = MongoDrawingRepository(cast(AsyncDatabase[dict[str, object]], fake_db))
    oid = str(ObjectId())

    await repo.list_for_product(ProductId.parse("BTC-USD"), None, 0, 10)
    await repo.list_for_product(ProductId.parse("BTC-USD"), Interval.H1, 0, 10)
    await repo.get(oid)
    await repo.update(oid, DrawingChanges(locked=True))
    await repo.set_visibility_for_product(ProductId.parse("BTC-USD"), False)

    supported = {"$in": [tool.value for tool in DrawingTool]}
    assert len(fake_db.collection.filters) == 7
    assert all(query["tool"] == supported for query in fake_db.collection.filters)
    assert "pitchfork" not in supported["$in"]


async def test_bulk_visibility_only_matches_drawings_in_the_other_state() -> None:
    fake_db = _RecordingDatabase()
    repo = MongoDrawingRepository(cast(AsyncDatabase[dict[str, object]], fake_db))

    await repo.set_visibility_for_product(ProductId.parse("BTC-USD"), False)
    await repo.set_visibility_for_product(ProductId.parse("BTC-USD"), True)

    hide_query, show_query = fake_db.collection.filters
    assert hide_query["visible"] == {"$ne": False}
    assert show_query["visible"] == {"$ne": True}
    assert hide_query["product_id"] == "BTC-USD"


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


@pytest.mark.integration
async def test_drawings_with_removed_tools_are_skipped_not_fatal() -> None:
    btc = ProductId.parse("BTC-USD")
    async with mongo_test_database() as db:
        repo = MongoDrawingRepository(db)
        kept = await repo.create(
            NewDrawing(
                product_id=btc,
                interval=None,
                tool=DrawingTool.TRENDLINE,
                anchors=[DrawingAnchor(time=1_700_000_000, price=Decimal("59000"))],
                style=DrawingStyle(
                    color="#2962ff", line_width=2, line_style=DrawingLineStyle.SOLID
                ),
            )
        )
        legacy_id = ObjectId()
        now = datetime.now(UTC)
        await db.get_collection("drawings").insert_one(
            {
                "_id": legacy_id,
                "product_id": "BTC-USD",
                "interval": None,
                "tool": "pitchfork",
                "anchors": [{"time": 1_700_000_000, "price": Decimal128("59000")}],
                "style": {
                    "color": "#2962ff",
                    "line_width": 2,
                    "line_style": "solid",
                    "fill_color": None,
                    "fill_opacity": None,
                },
                "label": None,
                "locked": False,
                "visible": True,
                "created_at": now,
                "updated_at": now,
            }
        )

        items, total = await repo.list_for_product(btc, None, 0, 10)
        assert ([item.id for item in items], total) == ([kept.id], 1)
        assert await repo.get(str(legacy_id)) is None
        assert await repo.update(str(legacy_id), DrawingChanges(locked=True)) is None
        assert await repo.delete_for_product(btc) == 2


@asynccontextmanager
async def _with_repository() -> AsyncIterator[MongoDrawingRepository]:
    async with mongo_test_database() as db:
        yield MongoDrawingRepository(db)
