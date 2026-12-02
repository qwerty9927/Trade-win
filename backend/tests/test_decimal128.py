"""Exact `Decimal` <-> BSON `Decimal128` conversion for stored prices and volumes."""

from decimal import Decimal

import pytest
from bson.decimal128 import Decimal128

from infrastructure.database.decimal128 import from_decimal128, to_decimal128
from shared.errors import DatabaseError


@pytest.mark.parametrize(
    "raw",
    ["0", "59162.9", "0.00000004", "123456789012345678901234567890.1234", "-1.5", "1E-30"],
)
def test_round_trip_is_exact(raw: str) -> None:
    value = Decimal(raw)

    stored = to_decimal128(value, "price")

    assert isinstance(stored, Decimal128)
    assert from_decimal128(stored, "price") == value
    assert str(from_decimal128(stored, "price")) == str(value)


@pytest.mark.parametrize("raw", ["NaN", "Infinity", "-Infinity", "1." + "1" * 40])
def test_values_that_cannot_be_stored_exactly_are_rejected(raw: str) -> None:
    with pytest.raises(DatabaseError, match="price"):
        to_decimal128(Decimal(raw), "price")


@pytest.mark.parametrize("stored", [None, "1.5", 1.5, Decimal128("NaN"), Decimal128("Infinity")])
def test_corrupt_stored_values_are_rejected(stored: object) -> None:
    with pytest.raises(DatabaseError, match="volume"):
        from_decimal128(stored, "volume")
