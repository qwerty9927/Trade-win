"""MongoDB implementation of `DrawingRepository`."""

from collections.abc import Mapping
from datetime import datetime

from bson import ObjectId
from bson.errors import InvalidId
from pymongo import DESCENDING, ReturnDocument
from pymongo.asynchronous.collection import AsyncCollection
from pymongo.asynchronous.database import AsyncDatabase
from pymongo.errors import PyMongoError

from domain.constants.drawing import MAX_ANCHORS_PER_DRAWING, MIN_ANCHORS_PER_DRAWING
from domain.entities.drawing import (
    Drawing,
    DrawingAnchor,
    DrawingChanges,
    DrawingStyle,
    NewDrawing,
)
from domain.errors import ValidationError
from domain.value_objects.drawing_tool import (
    DrawingLineStyle,
    DrawingTool,
    HexColor,
    parse_drawing_label,
    parse_fill_opacity,
    parse_stroke_width,
)
from domain.value_objects.interval import Interval
from domain.value_objects.product_id import ProductId
from infrastructure.database.decimal128 import from_decimal128, to_decimal128
from shared.errors import DatabaseError
from shared.helpers import ensure_utc, now_utc_ms

DRAWING_COLLECTION = "drawings"


class MongoDrawingRepository:
    """Persists chart drawings in MongoDB."""

    def __init__(self, db: AsyncDatabase[dict[str, object]]) -> None:
        self._collection: AsyncCollection[dict[str, object]] = db.get_collection(DRAWING_COLLECTION)

    async def list_for_product(
        self,
        product_id: ProductId,
        interval: Interval | None,
        skip: int,
        limit: int,
    ) -> tuple[list[Drawing], int]:
        """Return a page of drawings for `product_id` ordered newest first."""
        query = _build_list_query(product_id, interval)

        try:
            cursor = (
                self._collection.find(query)
                .sort([("created_at", DESCENDING), ("_id", DESCENDING)])
                .skip(skip)
                .limit(limit)
            )
            documents = await cursor.to_list(length=limit)
            total = await self._collection.count_documents(query)
        except (PyMongoError, OverflowError) as exc:
            raise DatabaseError(f"database error: {exc}") from exc
        return ([_to_drawing(doc) for doc in documents], total)

    async def get(self, drawing_id: str) -> Drawing | None:
        """Return matching drawing, or None for unknown or invalid ObjectId strings."""
        oid = _parse_object_id(drawing_id)

        if oid is None:
            return None

        try:
            doc = await self._collection.find_one(_by_id(oid))
        except PyMongoError as exc:
            raise DatabaseError(f"database error: {exc}") from exc
        return _to_drawing(doc) if doc is not None else None

    async def create(self, new: NewDrawing) -> Drawing:
        """Insert a new drawing document and return the persisted aggregate."""
        timestamp = now_utc_ms()
        oid = ObjectId()
        anchors = list(new.anchors)
        document: dict[str, object] = {
            "_id": oid,
            "product_id": new.product_id.value,
            "interval": new.interval.value if new.interval is not None else None,
            "tool": new.tool.value,
            "anchors": [_anchor_to_doc(anchor, idx) for idx, anchor in enumerate(anchors)],
            "style": _style_to_doc(new.style),
            "label": new.label,
            "locked": new.locked,
            "visible": new.visible,
            "created_at": timestamp,
            "updated_at": timestamp,
        }

        try:
            await self._collection.insert_one(document)
        except PyMongoError as exc:
            raise DatabaseError(f"database error: {exc}") from exc

        return Drawing(
            id=str(oid),
            product_id=new.product_id,
            interval=new.interval,
            tool=new.tool,
            anchors=anchors,
            style=new.style,
            label=new.label,
            locked=new.locked,
            visible=new.visible,
            created_at=timestamp,
            updated_at=timestamp,
        )

    async def update(self, drawing_id: str, changes: DrawingChanges) -> Drawing | None:
        """Apply `$set` updates and return the updated drawing, or None if missing."""
        oid = _parse_object_id(drawing_id)

        if oid is None:
            return None
        fields = _build_set_fields(changes)

        try:
            doc = await self._collection.find_one_and_update(
                _by_id(oid),
                {"$set": fields},
                return_document=ReturnDocument.AFTER,
            )
        except PyMongoError as exc:
            raise DatabaseError(f"database error: {exc}") from exc
        return _to_drawing(doc) if doc is not None else None

    async def delete(self, drawing_id: str) -> bool:
        """Delete one drawing by id; invalid ObjectIds return False."""
        oid = _parse_object_id(drawing_id)

        if oid is None:
            return False

        try:
            result = await self._collection.delete_one({"_id": oid})
        except PyMongoError as exc:
            raise DatabaseError(f"database error: {exc}") from exc
        return result.deleted_count == 1

    async def delete_for_product(self, product_id: ProductId) -> int:
        """Delete every drawing for `product_id` and return the removed count."""

        try:
            result = await self._collection.delete_many({"product_id": product_id.value})
        except PyMongoError as exc:
            raise DatabaseError(f"database error: {exc}") from exc
        return int(result.deleted_count)

    async def set_visibility_for_product(self, product_id: ProductId, visible: bool) -> int:
        """Set `visible` on supported drawings of `product_id` not already in that state.

        Only drawings whose visibility actually changes are matched, so `updated_at` moves
        only for them and the returned count is the number of drawings that changed.
        """

        try:
            result = await self._collection.update_many(
                {
                    "product_id": product_id.value,
                    "tool": _supported_tools(),
                    "visible": {"$ne": visible},
                },
                {"$set": {"visible": visible, "updated_at": now_utc_ms()}},
            )
        except PyMongoError as exc:
            raise DatabaseError(f"database error: {exc}") from exc
        return int(result.modified_count)


def _build_list_query(product_id: ProductId, interval: Interval | None) -> dict[str, object]:
    query: dict[str, object] = {"product_id": product_id.value, "tool": _supported_tools()}

    if interval is None:
        return query
    return {**query, "$or": [{"interval": None}, {"interval": interval.value}]}


def _by_id(oid: ObjectId) -> dict[str, object]:
    return {"_id": oid, "tool": _supported_tools()}


def _supported_tools() -> dict[str, object]:
    """Match only tools the app still supports, so drawings of removed tools are skipped."""
    return {"$in": [tool.value for tool in DrawingTool]}


def _parse_object_id(raw_id: str) -> ObjectId | None:
    try:
        return ObjectId(raw_id)
    except (InvalidId, TypeError):
        return None


def _anchor_to_doc(anchor: DrawingAnchor, index: int) -> dict[str, object]:
    return {
        "time": anchor.time,
        "price": to_decimal128(anchor.price, f"anchors[{index}].price"),
    }


def _style_to_doc(style: DrawingStyle) -> dict[str, object]:
    return {
        "color": style.color,
        "line_width": style.line_width,
        "line_style": style.line_style.value,
        "fill_color": style.fill_color,
        "fill_opacity": style.fill_opacity,
    }


def _build_set_fields(changes: DrawingChanges) -> dict[str, object]:
    fields: dict[str, object] = {"updated_at": now_utc_ms()}

    if changes.anchors is not None:
        fields["anchors"] = [
            _anchor_to_doc(anchor, idx) for idx, anchor in enumerate(changes.anchors)
        ]

    if changes.style is not None:
        fields["style"] = _style_to_doc(changes.style)

    if changes.clear_label:
        fields["label"] = None
    elif changes.label is not None:
        fields["label"] = changes.label

    if changes.locked is not None:
        fields["locked"] = changes.locked

    if changes.visible is not None:
        fields["visible"] = changes.visible
    return fields


def _to_drawing(doc: Mapping[str, object]) -> Drawing:
    raw_id = doc.get("_id")
    raw_product = doc.get("product_id")
    raw_interval = doc.get("interval")
    raw_tool = doc.get("tool")
    raw_anchors = doc.get("anchors")
    raw_style = doc.get("style")
    raw_label = doc.get("label")
    raw_locked = doc.get("locked")
    raw_visible = doc.get("visible")
    raw_created = doc.get("created_at")
    raw_updated = doc.get("updated_at")

    if not isinstance(raw_id, ObjectId | str) or not isinstance(raw_product, str):
        raise DatabaseError("corrupt drawing document: missing valid _id or product_id")

    if not isinstance(raw_tool, str):
        raise DatabaseError("corrupt drawing document: missing valid tool")

    if not isinstance(raw_locked, bool) or not isinstance(raw_visible, bool):
        raise DatabaseError("corrupt drawing document: invalid boolean flags")

    if not isinstance(raw_created, datetime) or not isinstance(raw_updated, datetime):
        raise DatabaseError("corrupt drawing document: invalid timestamps")

    if raw_interval is not None and not isinstance(raw_interval, str):
        raise DatabaseError("corrupt drawing document: invalid interval")

    if raw_label is not None and not isinstance(raw_label, str):
        raise DatabaseError("corrupt drawing document: invalid label")

    try:
        product_id = ProductId.parse(raw_product)
        interval = Interval.parse(raw_interval) if raw_interval is not None else None
        tool = DrawingTool.parse(raw_tool)
        anchors = _parse_anchors(raw_anchors)
        style = _parse_style(raw_style)
        label = parse_drawing_label(raw_label)
    except ValidationError as exc:
        raise DatabaseError(f"corrupt drawing document: {exc}") from exc

    return Drawing(
        id=str(raw_id),
        product_id=product_id,
        interval=interval,
        tool=tool,
        anchors=anchors,
        style=style,
        label=label,
        locked=raw_locked,
        visible=raw_visible,
        created_at=ensure_utc(raw_created),
        updated_at=ensure_utc(raw_updated),
    )


def _parse_anchors(raw_anchors: object) -> list[DrawingAnchor]:
    if not isinstance(raw_anchors, list) or not (
        MIN_ANCHORS_PER_DRAWING <= len(raw_anchors) <= MAX_ANCHORS_PER_DRAWING
    ):
        raise DatabaseError("corrupt drawing document: invalid anchors list")
    anchors: list[DrawingAnchor] = []

    for idx, item in enumerate(raw_anchors):
        if not isinstance(item, Mapping):
            raise DatabaseError("corrupt drawing document: anchor entry must be a mapping")
        raw_time = item.get("time")

        if not isinstance(raw_time, int) or isinstance(raw_time, bool):
            raise DatabaseError("corrupt drawing document: anchor time must be an integer")
        price = from_decimal128(item.get("price"), f"anchors[{idx}].price")
        anchors.append(DrawingAnchor(time=raw_time, price=price))
    return anchors


def _parse_style(raw_style: object) -> DrawingStyle:
    if not isinstance(raw_style, Mapping):
        raise DatabaseError("corrupt drawing document: invalid style mapping")
    raw_color = raw_style.get("color")
    raw_width = raw_style.get("line_width")
    raw_line_style = raw_style.get("line_style")
    raw_fill_color = raw_style.get("fill_color")
    raw_fill_opacity = raw_style.get("fill_opacity")

    if not isinstance(raw_color, str) or not isinstance(raw_line_style, str):
        raise DatabaseError("corrupt drawing document: invalid style strings")

    if not isinstance(raw_width, int) or isinstance(raw_width, bool):
        raise DatabaseError("corrupt drawing document: invalid style line_width")

    if raw_fill_color is not None and not isinstance(raw_fill_color, str):
        raise DatabaseError("corrupt drawing document: invalid style fill_color")

    if raw_fill_opacity is not None and (
        not isinstance(raw_fill_opacity, int | float) or isinstance(raw_fill_opacity, bool)
    ):
        raise DatabaseError("corrupt drawing document: invalid style fill_opacity")

    color = HexColor.parse(raw_color, field="style.color").value
    line_width = parse_stroke_width(raw_width)
    line_style = DrawingLineStyle.parse(raw_line_style)
    fill_color = (
        HexColor.parse(raw_fill_color, field="style.fill_color").value
        if raw_fill_color is not None
        else None
    )
    fill_opacity = parse_fill_opacity(
        float(raw_fill_opacity) if raw_fill_opacity is not None else None
    )
    return DrawingStyle(
        color=color,
        line_width=line_width,
        line_style=line_style,
        fill_color=fill_color,
        fill_opacity=fill_opacity,
    )
