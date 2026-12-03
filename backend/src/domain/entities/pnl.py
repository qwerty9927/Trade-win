"""Profit and loss results computed from a product's fills."""

from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal

from domain.value_objects.pnl_settings import CostBasisMethod, FeeMode
from domain.value_objects.product_id import ProductId
from domain.value_objects.trade import TradeId


@dataclass(frozen=True, slots=True)
class OpenLot:
    """Units still held from one buy, with the cost basis still attached to them."""

    trade_id: TradeId
    trade_time: datetime
    size: Decimal
    cost: Decimal


@dataclass(frozen=True, slots=True)
class PnlSummary:
    """Realized and unrealized P&L for one product, in its quote currency.

    `open_lots` lists the remaining FIFO lots and is empty for the average method,
    where the position is one pool. `unrealized_pnl` and `market_value` are None
    when no market price was given. Not tax advice.
    """

    product_id: ProductId
    method: CostBasisMethod
    fee_mode: FeeMode
    position_size: Decimal
    cost_basis: Decimal
    average_cost: Decimal | None
    realized_pnl: Decimal
    fees_paid: Decimal
    market_price: Decimal | None
    market_value: Decimal | None
    unrealized_pnl: Decimal | None
    fill_count: int
    open_lots: list[OpenLot]
