"""Resolve a product's recorded fills into the trades that actually count for P&L."""

from collections.abc import Sequence
from dataclasses import replace
from datetime import datetime

from domain.entities.fill import Fill
from domain.value_objects.trade import TradeId, TradeType


def effective_fills(fills: Sequence[Fill]) -> list[Fill]:
    """Apply reversals and corrections, returning plain fills oldest first.

    A `REVERSAL` removes the fill it names. A `CORRECTION` replaces the named fill's
    side, price, size and commission; when several corrections name one fill the one
    with the latest trade time (then trade id) wins. The corrected fill keeps its
    original trade time so lot order does not change. Adjustments that name an
    unknown or non-`FILL` trade are ignored.
    """
    ordered = sorted(fills, key=_chronological)
    reversed_ids = {
        fill.original_trade_id
        for fill in ordered
        if fill.trade_type is TradeType.REVERSAL and fill.original_trade_id is not None
    }
    corrections: dict[TradeId, Fill] = {
        fill.original_trade_id: fill
        for fill in ordered
        if fill.trade_type is TradeType.CORRECTION and fill.original_trade_id is not None
    }
    return [
        _corrected(fill, corrections.get(fill.trade_id))
        for fill in ordered
        if fill.trade_type is TradeType.FILL and fill.trade_id not in reversed_ids
    ]


def _corrected(fill: Fill, correction: Fill | None) -> Fill:

    if correction is None:
        return fill
    return replace(
        fill,
        side=correction.side,
        price=correction.price,
        size=correction.size,
        commission=correction.commission,
    )


def _chronological(fill: Fill) -> tuple[datetime, str]:
    return (fill.trade_time, fill.trade_id.value)
