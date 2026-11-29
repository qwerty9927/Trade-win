"""MongoDB implementation of `CollectorStateRepository`."""

from datetime import datetime

from pymongo.asynchronous.collection import AsyncCollection
from pymongo.asynchronous.database import AsyncDatabase
from pymongo.errors import PyMongoError

from domain.value_objects.product_id import ProductId
from infrastructure.database.mongo import COLLECTOR_STATE_COLLECTION
from shared.errors import DatabaseError
from shared.helpers import ensure_utc, now_utc_ms


class MongoCollectorStateRepository:
    """One document per market: `{_id: product_id, synced_through, updated_at}`."""

    def __init__(self, db: AsyncDatabase[dict[str, object]]) -> None:
        self._collection: AsyncCollection[dict[str, object]] = db.get_collection(
            COLLECTOR_STATE_COLLECTION
        )

    async def get(self, product: ProductId) -> datetime | None:
        """Return the stored resume point, or None for a market never synced."""
        try:
            doc = await self._collection.find_one({"_id": product.value})
        except PyMongoError as exc:
            raise DatabaseError(f"database error: {exc}") from exc
        if doc is None:
            return None
        synced_through = doc.get("synced_through")
        if not isinstance(synced_through, datetime):
            raise DatabaseError("corrupt collector_state document: invalid synced_through")
        return ensure_utc(synced_through)

    async def set(self, product: ProductId, synced_through: datetime) -> None:
        """Upsert the resume point for `product`."""
        try:
            await self._collection.update_one(
                {"_id": product.value},
                {
                    "$set": {
                        "synced_through": ensure_utc(synced_through),
                        "updated_at": now_utc_ms(),
                    }
                },
                upsert=True,
            )
        except PyMongoError as exc:
            raise DatabaseError(f"database error: {exc}") from exc
