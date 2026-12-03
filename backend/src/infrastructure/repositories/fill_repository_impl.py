"""MongoDB implementation of `FillRepository`. The trade id is the document `_id`."""

from collections.abc import Mapping
from datetime import datetime

from pymongo import ASCENDING, DESCENDING
from pymongo.asynchronous.collection import AsyncCollection
from pymongo.asynchronous.database import AsyncDatabase
from pymongo.errors import DuplicateKeyError, PyMongoError

from domain.entities.fill import Fill, NewFill
from domain.errors import ValidationError
from domain.value_objects.product_id import ProductId
from domain.value_objects.trade import TradeId, TradeSide, TradeType
from infrastructure.database.decimal128 import from_decimal128, to_decimal128
from shared.errors import DatabaseError
from shared.helpers import ensure_utc, now_utc_ms

FILL_COLLECTION = "fills"


class MongoFillRepository:
    """Persists trade journal fills in MongoDB."""

    def __init__(self, db: AsyncDatabase[dict[str, object]]) -> None:
        self._collection: AsyncCollection[dict[str, object]] = db.get_collection(FILL_COLLECTION)

    async def get(self, trade_id: TradeId) -> Fill | None:
        """Return the fill with `trade_id`, or None."""

        try:
            doc = await self._collection.find_one({"_id": trade_id.value})
        except PyMongoError as exc:
            raise DatabaseError(f"database error: {exc}") from exc
        return _to_fill(doc) if doc is not None else None

    async def insert(self, new: NewFill) -> Fill | None:
        """Insert `new`; return None when the trade id is already stored."""
        created_at = now_utc_ms()
        document = _to_document(new, created_at)

        try:
            await self._collection.insert_one(document)
        except DuplicateKeyError:
            return None
        except PyMongoError as exc:
            raise DatabaseError(f"database error: {exc}") from exc
        return _to_fill(document)

    async def list_page(
        self, product_id: ProductId | None, skip: int, limit: int
    ) -> tuple[list[Fill], int]:
        """Return a page ordered newest trade time first and the matching total."""
        query = {} if product_id is None else {"product_id": product_id.value}

        try:
            cursor = (
                self._collection.find(query)
                .sort([("trade_time", DESCENDING), ("_id", DESCENDING)])
                .skip(skip)
                .limit(limit)
            )
            documents = await cursor.to_list(length=limit)
            total = await self._collection.count_documents(query)
        except (PyMongoError, OverflowError) as exc:
            raise DatabaseError(f"database error: {exc}") from exc
        return ([_to_fill(doc) for doc in documents], total)

    async def list_for_product(self, product_id: ProductId, limit: int) -> list[Fill]:
        """Return up to `limit` fills of `product_id`, oldest trade time first."""

        try:
            cursor = (
                self._collection.find({"product_id": product_id.value})
                .sort([("trade_time", ASCENDING), ("_id", ASCENDING)])
                .limit(limit)
            )
            documents = await cursor.to_list(length=limit)
        except PyMongoError as exc:
            raise DatabaseError(f"database error: {exc}") from exc
        return [_to_fill(doc) for doc in documents]


def _to_document(new: NewFill, created_at: datetime) -> dict[str, object]:
    return {
        "_id": new.trade_id.value,
        "product_id": new.product_id.value,
        "side": new.side.value,
        "price": to_decimal128(new.price, "price"),
        "size": to_decimal128(new.size, "size"),
        "commission": to_decimal128(new.commission, "commission"),
        "trade_time": new.trade_time,
        "trade_type": new.trade_type.value,
        "original_trade_id": (
            new.original_trade_id.value if new.original_trade_id is not None else None
        ),
        "created_at": created_at,
    }


def _to_fill(doc: Mapping[str, object]) -> Fill:
    try:
        return Fill(
            trade_id=TradeId.parse(_text(doc, "_id")),
            product_id=ProductId.parse(_text(doc, "product_id")),
            side=TradeSide.parse(_text(doc, "side")),
            price=from_decimal128(doc.get("price"), "price"),
            size=from_decimal128(doc.get("size"), "size"),
            commission=from_decimal128(doc.get("commission"), "commission"),
            trade_time=_time(doc, "trade_time"),
            trade_type=TradeType.parse(_text(doc, "trade_type")),
            original_trade_id=_optional_trade_id(doc.get("original_trade_id")),
            created_at=_time(doc, "created_at"),
        )
    except ValidationError as exc:
        raise DatabaseError(f"corrupt fill document: {exc}") from exc


def _text(doc: Mapping[str, object], field: str) -> str:
    value = doc.get(field)

    if not isinstance(value, str):
        raise DatabaseError(f"corrupt fill document: {field} is not a string")
    return value


def _time(doc: Mapping[str, object], field: str) -> datetime:
    value = doc.get(field)

    if not isinstance(value, datetime):
        raise DatabaseError(f"corrupt fill document: {field} is not a datetime")
    return ensure_utc(value)


def _optional_trade_id(value: object) -> TradeId | None:

    if value is None:
        return None

    if not isinstance(value, str):
        raise DatabaseError("corrupt fill document: original_trade_id is not a string")
    return TradeId.parse(value, field="original_trade_id")
