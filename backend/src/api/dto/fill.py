"""Trade journal request/response schemas and their validation into domain inputs."""

from collections.abc import Callable
from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, field_serializer

from api.dto.common import join_validation_errors
from domain.constants.fill import DEFAULT_FILL_PAGE_LIMIT
from domain.entities.fill import Fill, NewFill
from domain.entities.pnl import OpenLot, PnlSummary
from domain.errors import ValidationError
from domain.value_objects.pnl_settings import CostBasisMethod, FeeMode
from domain.value_objects.product_id import ProductId
from domain.value_objects.trade import (
    TradeId,
    TradeSide,
    TradeType,
    parse_non_negative_decimal,
    parse_positive_decimal,
)
from shared.helpers import ensure_utc, format_decimal
from shared.pagination import MAX_PAGE, MAX_PAGE_SIZE, Pagination

NOT_TAX_ADVICE = (
    "Figures are computed from the fills you recorded, for your own tracking. "
    "Not tax advice: tax rules on cost basis and fees differ by country and platform."
)
_MICROS_PER_MILLI = 1000


class FillCreate(BaseModel):
    """Request payload for recording one fill (price, size and commission as decimals)."""

    model_config = ConfigDict(extra="forbid")

    trade_id: str
    product_id: str
    side: str
    price: Decimal
    size: Decimal
    commission: Decimal = Decimal("0")
    trade_time: datetime
    trade_type: str = TradeType.FILL.value
    original_trade_id: str | None = None

    def to_domain(self) -> NewFill:
        """Validate all fields and convert into `NewFill`."""
        trade_id, trade_id_err = _attempt(lambda: TradeId.parse(self.trade_id))
        product, product_err = _attempt(lambda: ProductId.parse(self.product_id))
        side, side_err = _attempt(lambda: TradeSide.parse(self.side))
        price, price_err = _attempt(lambda: parse_positive_decimal(self.price, "price"))
        size, size_err = _attempt(lambda: parse_positive_decimal(self.size, "size"))
        commission, commission_err = _attempt(
            lambda: parse_non_negative_decimal(self.commission, "commission")
        )
        trade_type, type_err = _attempt(lambda: TradeType.parse(self.trade_type))
        original, original_err = self._parse_original(trade_type, trade_id)
        errors = [
            trade_id_err,
            product_err,
            side_err,
            price_err,
            size_err,
            commission_err,
            type_err,
            original_err,
        ]

        if any(err is not None for err in errors):
            raise join_validation_errors(errors)
        assert trade_id is not None and product is not None and side is not None
        assert price is not None and size is not None and commission is not None
        assert trade_type is not None
        return NewFill(
            trade_id=trade_id,
            product_id=product,
            side=side,
            price=price,
            size=size,
            commission=commission,
            trade_time=_to_stored_time(self.trade_time),
            trade_type=trade_type,
            original_trade_id=original,
        )

    def _parse_original(
        self, trade_type: TradeType | None, trade_id: TradeId | None
    ) -> tuple[TradeId | None, str | None]:

        if trade_type is None:
            return (None, None)

        if not trade_type.is_adjustment:
            if self.original_trade_id is None:
                return (None, None)
            return (None, "original_trade_id: only allowed for REVERSAL and CORRECTION")

        if self.original_trade_id is None:
            return (None, "original_trade_id: required for REVERSAL and CORRECTION")
        original, err = _attempt(
            lambda: TradeId.parse(self.original_trade_id or "", field="original_trade_id")
        )

        if original is not None and original == trade_id:
            return (None, "original_trade_id: must differ from trade_id")
        return (original, err)


class FillListQuery(BaseModel):
    """Query parameters for listing fills, optionally for one product."""

    model_config = ConfigDict(extra="forbid")

    product_id: str | None = None
    page: int | None = None
    limit: int | None = None

    def to_domain(self) -> tuple[ProductId | None, Pagination]:
        """Validate the optional product and pagination bounds."""
        product: ProductId | None = None
        product_err: str | None = None

        if self.product_id is not None:
            product, product_err = _attempt(lambda: ProductId.parse(self.product_id or ""))
        page = 1 if self.page is None else self.page
        limit = DEFAULT_FILL_PAGE_LIMIT if self.limit is None else self.limit
        page_err = f"page: must be between 1 and {MAX_PAGE}" if not 1 <= page <= MAX_PAGE else None
        limit_err = (
            f"limit: must be between 1 and {MAX_PAGE_SIZE}"
            if not 1 <= limit <= MAX_PAGE_SIZE
            else None
        )

        if any(err is not None for err in (product_err, page_err, limit_err)):
            raise join_validation_errors([product_err, page_err, limit_err])
        return (product, Pagination(page=page, limit=limit))


class PnlQuery(BaseModel):
    """Query parameters for a product's P&L summary."""

    model_config = ConfigDict(extra="forbid")

    method: str = CostBasisMethod.FIFO.value
    fee_mode: str = FeeMode.IN_BASIS.value
    market_price: Decimal | None = None

    def to_domain(self) -> tuple[CostBasisMethod, FeeMode, Decimal | None]:
        """Validate method, fee mode and the optional positive market price."""
        method, method_err = _attempt(lambda: CostBasisMethod.parse(self.method))
        fee_mode, fee_err = _attempt(lambda: FeeMode.parse(self.fee_mode))
        market_price: Decimal | None = None
        price_err: str | None = None

        if self.market_price is not None:
            market_price, price_err = _attempt(
                lambda: parse_positive_decimal(self.market_price or Decimal(0), "market_price")
            )

        if any(err is not None for err in (method_err, fee_err, price_err)):
            raise join_validation_errors([method_err, fee_err, price_err])
        assert method is not None and fee_mode is not None
        return (method, fee_mode, market_price)


class _DecimalModel(BaseModel):
    """Serializes every `Decimal` field as a fixed-point string in JSON."""

    @field_serializer("*", when_used="json")
    def _serialize(self, value: object) -> object:
        return format_decimal(value) if isinstance(value, Decimal) else value


class FillRead(_DecimalModel):
    """Response representation of a recorded fill."""

    trade_id: str
    product_id: str
    side: str
    price: Decimal
    size: Decimal
    commission: Decimal
    trade_time: datetime
    trade_type: str
    original_trade_id: str | None
    created_at: datetime

    @classmethod
    def from_domain(cls, fill: Fill) -> "FillRead":
        """Map a `Fill` domain entity into its API response DTO."""
        return cls(
            trade_id=fill.trade_id.value,
            product_id=fill.product_id.value,
            side=fill.side.value,
            price=fill.price,
            size=fill.size,
            commission=fill.commission,
            trade_time=fill.trade_time,
            trade_type=fill.trade_type.value,
            original_trade_id=(
                fill.original_trade_id.value if fill.original_trade_id is not None else None
            ),
            created_at=fill.created_at,
        )


class OpenLotRead(_DecimalModel):
    """Response representation of a remaining FIFO lot."""

    trade_id: str
    trade_time: datetime
    size: Decimal
    cost: Decimal

    @classmethod
    def from_domain(cls, lot: OpenLot) -> "OpenLotRead":
        """Map an `OpenLot` into its API response DTO."""
        return cls(
            trade_id=lot.trade_id.value, trade_time=lot.trade_time, size=lot.size, cost=lot.cost
        )


class PnlRead(_DecimalModel):
    """P&L summary for one product in its quote currency. Not tax advice.

    `open_lots` is filled for the FIFO method only. `market_value` and
    `unrealized_pnl` are null unless `market_price` was given.
    """

    product_id: str
    method: str
    fee_mode: str
    position_size: Decimal
    cost_basis: Decimal
    average_cost: Decimal | None
    realized_pnl: Decimal
    fees_paid: Decimal
    market_price: Decimal | None
    market_value: Decimal | None
    unrealized_pnl: Decimal | None
    fill_count: int
    open_lots: list[OpenLotRead]

    @classmethod
    def from_domain(cls, summary: PnlSummary) -> "PnlRead":
        """Map a `PnlSummary` into its API response DTO."""
        return cls(
            product_id=summary.product_id.value,
            method=summary.method.value,
            fee_mode=summary.fee_mode.value,
            position_size=summary.position_size,
            cost_basis=summary.cost_basis,
            average_cost=summary.average_cost,
            realized_pnl=summary.realized_pnl,
            fees_paid=summary.fees_paid,
            market_price=summary.market_price,
            market_value=summary.market_value,
            unrealized_pnl=summary.unrealized_pnl,
            fill_count=summary.fill_count,
            open_lots=[OpenLotRead.from_domain(lot) for lot in summary.open_lots],
        )


def _attempt[T](parse: Callable[[], T]) -> tuple[T | None, str | None]:
    try:
        return (parse(), None)
    except ValidationError as exc:
        return (None, str(exc))


def _to_stored_time(value: datetime) -> datetime:
    """Normalize to UTC at millisecond precision, which is what Mongo stores."""
    utc = ensure_utc(value)
    return utc.replace(microsecond=(utc.microsecond // _MICROS_PER_MILLI) * _MICROS_PER_MILLI)
