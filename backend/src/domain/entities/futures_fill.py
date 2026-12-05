"""USDⓈ-M futures journal fill types. `NewFuturesFill` is pre-validated input."""

from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal

from domain.value_objects.leverage import Leverage
from domain.value_objects.product_id import ProductId
from domain.value_objects.trade import TradeId, TradeSide, TradeType


@dataclass(frozen=True, slots=True)
class NewFuturesFill:
    """Validated input for recording one of your own futures fills.

    `price` is in the quote currency per base unit, `size` in base units and
    `commission` in the quote currency. A `BUY` adds to a long or reduces a short;
    a `SELL` does the opposite. `original_trade_id` is set only for `REVERSAL` and
    `CORRECTION` fills.
    """

    trade_id: TradeId
    product_id: ProductId
    side: TradeSide
    price: Decimal
    size: Decimal
    commission: Decimal
    leverage: Leverage
    trade_time: datetime
    trade_type: TradeType = TradeType.FILL
    original_trade_id: TradeId | None = None


@dataclass(frozen=True, slots=True)
class FuturesFill:
    """Persisted futures fill, keyed by its unique `trade_id`."""

    trade_id: TradeId
    product_id: ProductId
    side: TradeSide
    price: Decimal
    size: Decimal
    commission: Decimal
    leverage: Leverage
    trade_time: datetime
    trade_type: TradeType
    original_trade_id: TradeId | None
    created_at: datetime

    def same_trade_as(self, new: NewFuturesFill) -> bool:
        """Return whether `new` carries exactly this fill's trade data (an idempotent replay)."""
        return (
            self.trade_id == new.trade_id
            and self.product_id == new.product_id
            and self.side == new.side
            and self.price == new.price
            and self.size == new.size
            and self.commission == new.commission
            and self.leverage == new.leverage
            and self.trade_time == new.trade_time
            and self.trade_type == new.trade_type
            and self.original_trade_id == new.original_trade_id
        )
