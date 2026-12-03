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
from infrastructure.database.decimal128 import from_decimal128, to_decimal128
from shared.errors import DatabaseError
from shared.helpers import ensure_utc, now_utc_ms

CANDLE_COLLECTION = "candles"
# Only 1m candles are stored; every chart interval is rolled up from them.
STORED_INTERVAL = Interval.M1
_MS_PER_SECOND = 1000


class MongoCandleRepository:
    """Stores one document per `(product_id, interval, time)`, replacing it on every write."""

    def __init__(self, db: AsyncDatabase[dict[str, object]]) -> None:
        self._collection: AsyncCollection[dict[str, object]] = db.get_collection(CANDLE_COLLECTION)

    async def upsert_many(
        self, product: ProductId, interval: Interval, candles: Sequence[Candle]
    ) -> None:
        """Insert or replace each candle in one unordered bulk write."""

        if not candles:
            return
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

    async def find_range(
        self, product: ProductId, interval: Interval, start: datetime, end: datetime
    ) -> list[Candle]:
        """Group stored minutes into `interval` buckets in one aggregation, oldest first."""
        pipeline = _rollup_pipeline(product, interval, ensure_utc(start), ensure_utc(end))

        try:
            cursor = await self._collection.aggregate(pipeline)
            documents = await cursor.to_list()
        except PyMongoError as exc:
            raise DatabaseError(f"database error: {exc}") from exc
        return [_from_bucket(document) for document in documents]

    async def earliest_time(self, product: ProductId) -> datetime | None:
        """Return the time of the oldest stored minute for `product`."""

        try:
            document = await self._collection.find_one(
                {"product_id": product.value, "interval": STORED_INTERVAL.value},
                projection={"time": 1, "_id": 0},
                sort=[("time", 1)],
            )
        except PyMongoError as exc:
            raise DatabaseError(f"database error: {exc}") from exc

        if document is None:
            return None
        return _read_time(document.get("time"))


def _rollup_pipeline(
    product: ProductId, interval: Interval, start: datetime, end: datetime
) -> list[dict[str, object]]:
    epoch_ms = {"$toLong": "$time"}
    bucket_ms = interval.seconds * _MS_PER_SECOND
    bucket = {"$toDate": {"$subtract": [epoch_ms, {"$mod": [epoch_ms, bucket_ms]}]}}
    return [
        {
            "$match": {
                "product_id": product.value,
                "interval": STORED_INTERVAL.value,
                "time": {"$gte": start, "$lte": end},
            }
        },
        # `$first`/`$last` follow this order, giving each bucket its open and close.
        {"$sort": {"time": 1}},
        {
            "$group": {
                "_id": bucket,
                "open": {"$first": "$open"},
                "high": {"$max": "$high"},
                "low": {"$min": "$low"},
                "close": {"$last": "$close"},
                "volume": {"$sum": "$volume"},
            }
        },
        {"$sort": {"_id": 1}},
    ]


def _from_bucket(document: dict[str, object]) -> Candle:
    return Candle(
        time=_read_time(document.get("_id")),
        open=from_decimal128(document.get("open"), "open"),
        high=from_decimal128(document.get("high"), "high"),
        low=from_decimal128(document.get("low"), "low"),
        close=from_decimal128(document.get("close"), "close"),
        volume=from_decimal128(document.get("volume"), "volume"),
    )


def _read_time(value: object) -> datetime:
    if not isinstance(value, datetime):
        raise DatabaseError("corrupt candle document: invalid time")
    return ensure_utc(value)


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
