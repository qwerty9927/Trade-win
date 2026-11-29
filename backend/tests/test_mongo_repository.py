"""Integration tests against a real MongoDB instance.

Run with: `MONGODB_TEST_URL=mongodb://localhost:27017 pytest -m integration`
"""

import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import pytest
from bson import ObjectId

from config.settings import Settings
from domain.entities.watchlist import NewWatchlist, WatchlistChanges
from domain.errors import ConflictError
from infrastructure.database.mongo import (
    MongoHealth,
    create_client,
    ensure_indexes,
    get_database,
)
from infrastructure.repositories.watchlist_repository_impl import (
    MongoWatchlistRepository,
)

pytestmark = pytest.mark.integration


async def test_crud_roundtrip() -> None:
    async with _with_repository() as repo:
        created = await repo.create(NewWatchlist(name="Majors", symbols=["BTCUSD"]))

        assert await repo.get(created.id) == created
        updated = await repo.update(created.id, WatchlistChanges(symbols=["ETHUSD"]))
        assert updated is not None
        assert updated.symbols == ["ETHUSD"]

        items, total = await repo.list_page(0, 10)
        assert (len(items), total) == (1, 1)
        assert await repo.delete(created.id) is True
        assert await repo.get(created.id) is None


async def test_duplicate_names_conflict_on_create_and_rename() -> None:
    async with _with_repository() as repo:
        await repo.create(NewWatchlist(name="Same", symbols=[]))
        other = await repo.create(NewWatchlist(name="Other", symbols=[]))

        with pytest.raises(ConflictError):
            await repo.create(NewWatchlist(name="Same", symbols=[]))
        with pytest.raises(ConflictError):
            await repo.update(other.id, WatchlistChanges(name="Same"))


async def test_invalid_object_id_is_treated_as_missing() -> None:
    async with _with_repository() as repo:
        assert await repo.get("nope") is None
        assert await repo.update("nope", WatchlistChanges()) is None
        assert await repo.delete("nope") is False


@asynccontextmanager
async def _with_repository() -> AsyncIterator[MongoWatchlistRepository]:
    url = os.environ.get("MONGODB_TEST_URL", "").strip()
    if not url:
        pytest.skip("needs MongoDB; set MONGODB_TEST_URL to run integration tests")

    db_name = f"test_{ObjectId()}"
    defaults = Settings.from_lookup(lambda _key: None)
    settings = defaults.model_copy(
        update={
            "mongodb_url": url,
            "mongodb_db_name": db_name,
            "mongodb_server_selection_timeout_ms": 3000,
        }
    )
    client = create_client(settings)
    db = get_database(client, settings)
    reachable = False
    try:
        reachable = await MongoHealth(db).ping()
        if not reachable:
            pytest.fail("MongoDB not reachable")
        await ensure_indexes(db)
        yield MongoWatchlistRepository(db, indexes_ensured=True)
    finally:
        if reachable:
            await client.drop_database(db_name)
        await client.close()
