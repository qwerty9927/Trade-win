"""MongoDB implementation of `CandleRepository`."""

from collections.abc import Sequence
from datetime import datetime

from pymongo import ReplaceOne
from pymongo.asynchronous.collection import AsyncCollection
from pymongo.asynchronous.database import AsyncDatabase
from pymongo.errors import PyMongoError

from domain.entities.market import Candle
from domain.value_objects.interval import Interval
from domain.value_objects.product_id import ProductId
from infrastructure.database.decimal128 import to_decimal128
from infrastructure.database.mongo import CANDLE_COLLECTION, IndexGuard
from shared.errors import DatabaseError
from shared.helpers import ensure_utc, now_utc_ms


class MongoCandleRepository:
    """Stores one document per `(product_id, interval, time)`, replacing it on every write."""

    def __init__(
        self,
        db: AsyncDatabase[dict[str, object]],
        *,
        indexes_ensured: bool = False,
    ) -> None:
        self._collection: AsyncCollection[dict[str, object]] = db.get_collection(CANDLE_COLLECTION)
        self._indexes = IndexGuard(db, ensured=indexes_ensured)

    async def upsert_many(
        self, product: ProductId, interval: Interval, candles: Sequence[Candle]
    ) -> None:
        """Insert or replace each candle in one unordered bulk write."""
        if not candles:
            return
        await self._indexes.ensure()
        updated_at = now_utc_ms()
        operations: list[ReplaceOne[dict[str, object]]] = []
        for candle in candles:
            document = _to_document(product, interval, candle, updated_at)
            key = {
                "product_id": product.value,
                "interval": interval.value,
                "time": document["time"],
            }
            operations.append(ReplaceOne(key, document, upsert=True))
        try:
            await self._collection.bulk_write(operations, ordered=False)
        except PyMongoError as exc:
            raise DatabaseError(f"database error: {exc}") from exc


def _to_document(
    product: ProductId, interval: Interval, candle: Candle, updated_at: datetime
) -> dict[str, object]:
    return {
        "product_id": product.value,
        "interval": interval.value,
        "time": ensure_utc(candle.time),
        "open": to_decimal128(candle.open, "open"),
        "high": to_decimal128(candle.high, "high"),
        "low": to_decimal128(candle.low, "low"),
        "close": to_decimal128(candle.close, "close"),
        "volume": to_decimal128(candle.volume, "volume"),
        "updated_at": updated_at,
    }
