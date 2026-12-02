"""Exact conversion between domain `Decimal` values and BSON `Decimal128`."""

import decimal
from decimal import Decimal

from bson.decimal128 import Decimal128

from shared.errors import DatabaseError


def to_decimal128(value: Decimal, field: str) -> Decimal128:
    """Return `value` as Decimal128, refusing anything that would not round-trip exactly."""

    if not value.is_finite():
        raise DatabaseError(f"cannot store {field}: {value} is not a finite number")

    try:
        return Decimal128(value)
    except (decimal.Inexact, decimal.InvalidOperation, decimal.Overflow) as exc:
        raise DatabaseError(f"cannot store {field} exactly as Decimal128") from exc


def from_decimal128(value: object, field: str) -> Decimal:
    """Read a stored Decimal128 back as `Decimal`; raise DatabaseError for anything else."""

    if not isinstance(value, Decimal128):
        raise DatabaseError(f"corrupt document: {field} is not a Decimal128")
    result = value.to_decimal()

    if not result.is_finite():
        raise DatabaseError(f"corrupt document: {field} is not a finite number")
    return result
