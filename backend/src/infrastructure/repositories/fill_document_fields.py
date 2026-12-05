"""Typed field readers shared by the spot and futures fill repositories.

Each reader raises DatabaseError naming `kind` (e.g. `fill`, `futures fill`) when a
stored document does not hold what the journal wrote.
"""

from collections.abc import Mapping
from datetime import datetime

from domain.value_objects.trade import TradeId
from shared.errors import DatabaseError
from shared.helpers import ensure_utc


def read_text(doc: Mapping[str, object], field: str, kind: str) -> str:
    """Return the string at `field`."""
    value = doc.get(field)

    if not isinstance(value, str):
        raise DatabaseError(f"corrupt {kind} document: {field} is not a string")
    return value


def read_time(doc: Mapping[str, object], field: str, kind: str) -> datetime:
    """Return the datetime at `field`, as UTC."""
    value = doc.get(field)

    if not isinstance(value, datetime):
        raise DatabaseError(f"corrupt {kind} document: {field} is not a datetime")
    return ensure_utc(value)


def read_optional_trade_id(value: object, kind: str) -> TradeId | None:
    """Return the trade id in `value`, or None when it is null."""

    if value is None:
        return None

    if not isinstance(value, str):
        raise DatabaseError(f"corrupt {kind} document: original_trade_id is not a string")
    return TradeId.parse(value, field="original_trade_id")
