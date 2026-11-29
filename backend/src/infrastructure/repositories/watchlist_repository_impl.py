"""MongoDB implementation of `WatchlistRepository`."""

import asyncio
from collections.abc import Mapping
from datetime import datetime

from bson import ObjectId
from bson.errors import InvalidId
from pymongo import DESCENDING, ReturnDocument
from pymongo.asynchronous.collection import AsyncCollection
from pymongo.asynchronous.database import AsyncDatabase
from pymongo.errors import DuplicateKeyError, PyMongoError

from domain.entities.watchlist import NewWatchlist, Watchlist, WatchlistChanges
from domain.errors import ConflictError
from infrastructure.database.mongo import WATCHLIST_COLLECTION, ensure_indexes
from shared.errors import DatabaseError
from shared.helpers import ensure_utc, now_utc_ms


class MongoWatchlistRepository:
    """Persists watchlists in MongoDB."""

    def __init__(
        self,
        db: AsyncDatabase[dict[str, object]],
        *,
        indexes_ensured: bool = False,
    ) -> None:
        self._db = db
        self._collection: AsyncCollection[dict[str, object]] = db.get_collection(
            WATCHLIST_COLLECTION
        )
        self._indexes_ensured = indexes_ensured
        self._index_lock = asyncio.Lock()

    async def list_page(self, skip: int, limit: int) -> tuple[list[Watchlist], int]:
        """Return a page ordered newest first along with the total document count."""
        await self._ensure_indexes_once()
        try:
            cursor = (
                self._collection.find({})
                .sort([("created_at", DESCENDING), ("_id", DESCENDING)])
                .skip(skip)
                .limit(limit)
            )
            documents = await cursor.to_list(length=limit)
            total = await self._collection.count_documents({})
        except (PyMongoError, OverflowError) as exc:
            raise DatabaseError(f"database error: {exc}") from exc
        return ([_to_watchlist(doc) for doc in documents], total)

    async def get(self, watchlist_id: str) -> Watchlist | None:
        """Return matching watchlist, or None for unknown or invalid ObjectId strings."""
        oid = _parse_object_id(watchlist_id)
        if oid is None:
            return None
        try:
            doc = await self._collection.find_one({"_id": oid})
        except PyMongoError as exc:
            raise DatabaseError(f"database error: {exc}") from exc
        return _to_watchlist(doc) if doc is not None else None

    async def create(self, new: NewWatchlist) -> Watchlist:
        """Insert a new watchlist; raise ConflictError when name is taken."""
        await self._ensure_indexes_once()
        timestamp = now_utc_ms()
        oid = ObjectId()
        symbols = list(new.symbols)
        document: dict[str, object] = {
            "_id": oid,
            "name": new.name,
            "symbols": symbols,
            "created_at": timestamp,
            "updated_at": timestamp,
        }
        try:
            await self._collection.insert_one(document)
        except DuplicateKeyError as exc:
            raise ConflictError.watchlist_name_taken(new.name) from exc
        except PyMongoError as exc:
            raise DatabaseError(f"database error: {exc}") from exc

        return Watchlist(
            id=str(oid),
            name=new.name,
            symbols=symbols,
            created_at=timestamp,
            updated_at=timestamp,
        )

    async def update(self, watchlist_id: str, changes: WatchlistChanges) -> Watchlist | None:
        """Apply `$set` updates and return the updated watchlist, or None if missing."""
        oid = _parse_object_id(watchlist_id)
        if oid is None:
            return None
        await self._ensure_indexes_once()
        fields = _build_set_fields(changes)
        try:
            doc = await self._collection.find_one_and_update(
                {"_id": oid},
                {"$set": fields},
                return_document=ReturnDocument.AFTER,
            )
        except DuplicateKeyError as exc:
            raise ConflictError.watchlist_name_taken(changes.name or "") from exc
        except PyMongoError as exc:
            raise DatabaseError(f"database error: {exc}") from exc
        return _to_watchlist(doc) if doc is not None else None

    async def delete(self, watchlist_id: str) -> bool:
        """Delete one watchlist by id; invalid ObjectIds return False."""
        oid = _parse_object_id(watchlist_id)
        if oid is None:
            return False
        try:
            result = await self._collection.delete_one({"_id": oid})
        except PyMongoError as exc:
            raise DatabaseError(f"database error: {exc}") from exc
        return result.deleted_count == 1

    async def _ensure_indexes_once(self) -> None:
        if self._indexes_ensured:
            return
        async with self._index_lock:
            if self._indexes_ensured:
                return
            try:
                await ensure_indexes(self._db)
            except PyMongoError as exc:
                raise DatabaseError(f"database error: {exc}") from exc
            self._indexes_ensured = True


def _parse_object_id(raw_id: str) -> ObjectId | None:
    try:
        return ObjectId(raw_id)
    except (InvalidId, TypeError):
        return None


def _build_set_fields(changes: WatchlistChanges) -> dict[str, object]:
    fields: dict[str, object] = {"updated_at": now_utc_ms()}
    if changes.name is not None:
        fields["name"] = changes.name
    if changes.symbols is not None:
        fields["symbols"] = list(changes.symbols)
    return fields


def _to_watchlist(doc: Mapping[str, object]) -> Watchlist:
    raw_id = doc.get("_id")
    raw_name = doc.get("name")
    raw_symbols = doc.get("symbols")
    raw_created = doc.get("created_at")
    raw_updated = doc.get("updated_at")
    if not isinstance(raw_id, ObjectId | str) or not isinstance(raw_name, str):
        raise DatabaseError("corrupt watchlist document: missing valid _id or name")
    if not isinstance(raw_created, datetime) or not isinstance(raw_updated, datetime):
        raise DatabaseError("corrupt watchlist document: invalid timestamps")
    if raw_symbols is None:
        symbols: list[str] = []
    elif isinstance(raw_symbols, list) and all(isinstance(item, str) for item in raw_symbols):
        symbols = list(raw_symbols)
    else:
        raise DatabaseError("corrupt watchlist document: invalid symbols field")

    return Watchlist(
        id=str(raw_id),
        name=raw_name,
        symbols=symbols,
        created_at=ensure_utc(raw_created),
        updated_at=ensure_utc(raw_updated),
    )
