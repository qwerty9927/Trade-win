"""USDⓈ-M futures journal fill types. `NewFuturesFill` is pre-validated input."""

from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal

from domain.value_objects.exit_levels import ExitLevels
from domain.value_objects.leverage import Leverage
from domain.value_objects.product_id import ProductId
from domain.value_objects.trade import TradeId, TradeSide, TradeType


@dataclass(frozen=True, slots=True)
class NewFuturesFill:
    """Validated input for recording one of your own futures fills.

    `price` is in the quote currency per base unit, `size` in base units and
    `commission` in the quote currency. A `BUY` adds to a long or reduces a short;
    a `SELL` does the opposite. `original_trade_id` is set only for `REVERSAL` and
    `CORRECTION` fills. `exit_levels` are your planned take profit and stop loss; they
    are not trade data and never change the position.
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
    exit_levels: ExitLevels | None = None


@dataclass(frozen=True, slots=True)
class FuturesFill:
    """Persisted futures fill, keyed by its unique `trade_id`.

    `exit_levels` and `show_on_chart` (whether the panel draws its position box) are
    display settings, so `same_trade_as` ignores them.
    """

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
    exit_levels: ExitLevels | None = None
    show_on_chart: bool = True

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


@dataclass(frozen=True, slots=True)
class FuturesFillChanges:
    """Requested edit of a fill's display settings, before checking it against the fill.

    `take_profit` / `stop_loss` replace the exit levels (both or neither);
    `clear_exit_levels` removes them.
    """

    take_profit: Decimal | None = None
    stop_loss: Decimal | None = None
    clear_exit_levels: bool = False
    show_on_chart: bool | None = None

    def is_empty(self) -> bool:
        """Return True when nothing would change."""
        return (
            self.take_profit is None
            and self.stop_loss is None
            and not self.clear_exit_levels
            and self.show_on_chart is None
        )


@dataclass(frozen=True, slots=True)
class FuturesFillPatch:
    """Validated edit to store: new exit levels when `set_exit_levels`, and/or visibility."""

    set_exit_levels: bool = False
    exit_levels: ExitLevels | None = None
    show_on_chart: bool | None = None
