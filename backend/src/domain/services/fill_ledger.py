"""Resolve a product's recorded fills into the trades that actually count for P&L."""

from collections.abc import Sequence
from dataclasses import replace
from datetime import datetime
from decimal import Decimal
from typing import Any, ClassVar, Protocol

from domain.value_objects.trade import TradeId, TradeSide, TradeType


class LedgerFill(Protocol):
    """Any frozen fill dataclass the ledger can resolve (spot or futures)."""

    __dataclass_fields__: ClassVar[dict[str, Any]]

    @property
    def trade_id(self) -> TradeId: ...

    @property
    def side(self) -> TradeSide: ...

    @property
    def price(self) -> Decimal: ...

    @property
    def size(self) -> Decimal: ...

    @property
    def commission(self) -> Decimal: ...

    @property
    def trade_time(self) -> datetime: ...

    @property
    def trade_type(self) -> TradeType: ...

    @property
    def original_trade_id(self) -> TradeId | None: ...


def effective_fills[F: LedgerFill](fills: Sequence[F]) -> list[F]:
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
    corrections: dict[TradeId, F] = {
        fill.original_trade_id: fill
        for fill in ordered
        if fill.trade_type is TradeType.CORRECTION and fill.original_trade_id is not None
    }
    return [
        _corrected(fill, corrections.get(fill.trade_id))
        for fill in ordered
        if fill.trade_type is TradeType.FILL and fill.trade_id not in reversed_ids
    ]


def _corrected[F: LedgerFill](fill: F, correction: F | None) -> F:

    if correction is None:
        return fill
    return replace(
        fill,
        side=correction.side,
        price=correction.price,
        size=correction.size,
        commission=correction.commission,
    )


def _chronological(fill: LedgerFill) -> tuple[datetime, str]:
    return (fill.trade_time, fill.trade_id.value)
