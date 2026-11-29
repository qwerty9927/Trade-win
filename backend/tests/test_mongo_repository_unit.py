"""Unit tests for MongoDB repository document validation."""

from datetime import UTC, datetime
from typing import cast

import pytest
from bson import ObjectId
from pymongo.asynchronous.database import AsyncDatabase

from infrastructure.repositories.watchlist_repository_impl import MongoWatchlistRepository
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


async def test_corrupt_mongo_document_raises_database_error() -> None:
    now = datetime.now(UTC)
    corrupt_docs: list[dict[str, object]] = [
        {"_id": ObjectId(), "name": "Missing timestamps"},
        {"_id": 123, "name": "Bad id", "created_at": now, "updated_at": now},
        {
            "_id": ObjectId(),
            "name": "Bad symbols",
            "symbols": [1, 2],
            "created_at": now,
            "updated_at": now,
        },
        {
            "_id": ObjectId(),
            "name": "Bad timestamp type",
            "symbols": [],
            "created_at": "2026-01-01",
            "updated_at": "2026-01-01",
        },
    ]
    oid_str = str(ObjectId())
    for doc in corrupt_docs:
        fake_db = cast(AsyncDatabase[dict[str, object]], _FakeDatabase(doc))
        repo = MongoWatchlistRepository(fake_db, indexes_ensured=True)
        with pytest.raises(DatabaseError):
            await repo.get(oid_str)
