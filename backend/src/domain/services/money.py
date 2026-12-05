"""Rounding shared by the trade journal calculators."""

from decimal import ROUND_HALF_EVEN, Decimal

from domain.constants.fill import PNL_MONEY_STEP


def round_money(value: Decimal) -> Decimal:
    """Round to `PNL_MONEY_STEP` and drop trailing zeros (`47.50000000` -> `47.5`)."""
    return value.quantize(PNL_MONEY_STEP, rounding=ROUND_HALF_EVEN).normalize()
