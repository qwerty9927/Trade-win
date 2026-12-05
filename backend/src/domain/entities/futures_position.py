"""Net USDⓈ-M futures position computed from a product's futures fills."""

from dataclasses import dataclass
from decimal import Decimal
from enum import StrEnum

from domain.value_objects.leverage import Leverage
from domain.value_objects.product_id import ProductId


class PositionSide(StrEnum):
    """Direction of the net position."""

    LONG = "LONG"
    SHORT = "SHORT"
    FLAT = "FLAT"


@dataclass(frozen=True, slots=True)
class FuturesPosition:
    """One-way net position for one product, in its quote currency.

    `size` is always >= 0; `side` gives the direction. `entry_price` is the average
    entry of the open size and None when flat. `realized_pnl` is closed-trade P&L
    minus every fee paid, and `fees_paid` repeats the fee total on its own.
    `leverage` is the latest fill's (None with no fills). Unrealized P&L needs a live
    price, so callers compute it. Estimates for your own tracking only.
    """

    product_id: ProductId
    side: PositionSide
    size: Decimal
    entry_price: Decimal | None
    leverage: Leverage | None
    realized_pnl: Decimal
    fees_paid: Decimal
    fill_count: int
