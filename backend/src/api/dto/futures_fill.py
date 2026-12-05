"""Futures journal request/response schemas and their validation into domain inputs."""

from datetime import datetime
from decimal import Decimal

from pydantic import StrictInt

from api.dto.common import DecimalModel, attempt_parse, join_validation_errors
from api.dto.fill import FillPayload
from domain.entities.futures_fill import FuturesFill, NewFuturesFill
from domain.entities.futures_position import FuturesPosition
from domain.value_objects.leverage import Leverage

NOT_SENT_TO_AN_EXCHANGE = (
    "This only records a trade you already made elsewhere, for your own tracking; "
    "nothing is sent to an exchange."
)
NOT_INVESTMENT_ADVICE = (
    "Estimates from the fills you recorded; live prices may differ from the exchange's "
    "mark price. Not investment advice."
)


class FuturesFillCreate(FillPayload):
    """Request payload for recording one USDⓈ-M futures fill with its leverage."""

    leverage: StrictInt

    def to_domain(self) -> NewFuturesFill:
        """Validate all fields, leverage included, and convert into `NewFuturesFill`."""
        leverage, leverage_err = attempt_parse(lambda: Leverage.parse(self.leverage))
        fill = self.validated_fill([leverage_err])

        if leverage is None:
            raise join_validation_errors([leverage_err])
        return NewFuturesFill(
            trade_id=fill.trade_id,
            product_id=fill.product_id,
            side=fill.side,
            price=fill.price,
            size=fill.size,
            commission=fill.commission,
            leverage=leverage,
            trade_time=fill.trade_time,
            trade_type=fill.trade_type,
            original_trade_id=fill.original_trade_id,
        )


class FuturesFillRead(DecimalModel):
    """Response representation of a recorded futures fill."""

    trade_id: str
    product_id: str
    side: str
    price: Decimal
    size: Decimal
    commission: Decimal
    leverage: int
    trade_time: datetime
    trade_type: str
    original_trade_id: str | None
    created_at: datetime

    @classmethod
    def from_domain(cls, fill: FuturesFill) -> "FuturesFillRead":
        """Map a `FuturesFill` domain entity into its API response DTO."""
        return cls(
            trade_id=fill.trade_id.value,
            product_id=fill.product_id.value,
            side=fill.side.value,
            price=fill.price,
            size=fill.size,
            commission=fill.commission,
            leverage=fill.leverage.value,
            trade_time=fill.trade_time,
            trade_type=fill.trade_type.value,
            original_trade_id=(
                fill.original_trade_id.value if fill.original_trade_id is not None else None
            ),
            created_at=fill.created_at,
        )


class FuturesPositionRead(DecimalModel):
    """Net one-way futures position for one product in its quote currency.

    `entry_price` is null when flat and `leverage` is null with no fills. Unrealized
    P&L needs a live price, so clients compute it.
    """

    product_id: str
    side: str
    size: Decimal
    entry_price: Decimal | None
    leverage: int | None
    realized_pnl: Decimal
    fees_paid: Decimal
    fill_count: int

    @classmethod
    def from_domain(cls, position: FuturesPosition) -> "FuturesPositionRead":
        """Map a `FuturesPosition` into its API response DTO."""
        return cls(
            product_id=position.product_id.value,
            side=position.side.value,
            size=position.size,
            entry_price=position.entry_price,
            leverage=position.leverage.value if position.leverage is not None else None,
            realized_pnl=position.realized_pnl,
            fees_paid=position.fees_paid,
            fill_count=position.fill_count,
        )
