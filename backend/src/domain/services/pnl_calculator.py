"""Realized and unrealized P&L over lots, by FIFO or average cost. Not tax advice.

Every buy opens a lot `(size, cost)`. A sell realizes `proceeds - basis of units sold`;
the cost-basis method only decides which basis leaves the position. Fee treatment is
the explicit `FeeMode` setting, and it moves P&L between realized and unrealized
without changing the total.
"""

from collections.abc import Sequence
from dataclasses import dataclass, replace
from decimal import ROUND_HALF_EVEN, Decimal, localcontext

from domain.constants.fill import PNL_MONEY_STEP, PNL_PRECISION
from domain.entities.fill import Fill
from domain.entities.pnl import OpenLot, PnlSummary
from domain.errors import ConflictError
from domain.services.fill_ledger import effective_fills
from domain.value_objects.pnl_settings import CostBasisMethod, FeeMode
from domain.value_objects.product_id import ProductId
from domain.value_objects.trade import TradeSide

_ZERO = Decimal("0")


@dataclass(frozen=True, slots=True)
class _Book:
    """Running state while replaying fills; replaced, never mutated."""

    lots: tuple[OpenLot, ...] = ()
    realized: Decimal = _ZERO
    fees: Decimal = _ZERO

    @property
    def size(self) -> Decimal:
        return sum((lot.size for lot in self.lots), _ZERO)

    @property
    def cost(self) -> Decimal:
        return sum((lot.cost for lot in self.lots), _ZERO)


def compute_pnl(
    product_id: ProductId,
    fills: Sequence[Fill],
    method: CostBasisMethod,
    fee_mode: FeeMode,
    market_price: Decimal | None = None,
) -> PnlSummary:
    """Replay `fills` (reversals and corrections applied) and summarize P&L.

    Raises ConflictError when a sell is larger than the position held at its time.
    """
    trades = effective_fills(fills)

    with localcontext() as ctx:
        ctx.prec = PNL_PRECISION
        book = _Book()

        for fill in trades:
            book = _apply(book, fill, method, fee_mode)
        return _summarize(product_id, book, method, fee_mode, market_price, len(trades))


def _apply(book: _Book, fill: Fill, method: CostBasisMethod, fee_mode: FeeMode) -> _Book:
    fees = book.fees + fill.commission
    fee_in_basis = fill.commission if fee_mode is FeeMode.IN_BASIS else _ZERO
    fee_realized = fill.commission if fee_mode is FeeMode.REALIZED else _ZERO
    notional = fill.price * fill.size

    if fill.side is TradeSide.BUY:
        lot = OpenLot(
            trade_id=fill.trade_id,
            trade_time=fill.trade_time,
            size=fill.size,
            cost=notional + fee_in_basis,
        )
        return _Book(lots=(*book.lots, lot), realized=book.realized - fee_realized, fees=fees)

    if fill.size > book.size:
        raise ConflictError.sell_exceeds_position(fill.trade_id.value)
    basis, lots = (
        _sell_fifo(book.lots, fill.size)
        if method is CostBasisMethod.FIFO
        else _sell_average(book.lots, fill.size)
    )
    proceeds = notional - fee_in_basis - fee_realized
    return _Book(lots=lots, realized=book.realized + proceeds - basis, fees=fees)


def _sell_fifo(lots: tuple[OpenLot, ...], size: Decimal) -> tuple[Decimal, tuple[OpenLot, ...]]:
    """Consume the oldest lots first; return `(basis removed, remaining lots)`."""
    remaining = size
    basis = _ZERO
    kept: list[OpenLot] = []

    for lot in lots:
        if remaining <= 0:
            kept.append(lot)
        elif lot.size <= remaining:
            basis += lot.cost
            remaining -= lot.size
        else:
            taken = lot.cost * remaining / lot.size
            basis += taken
            kept.append(replace(lot, size=lot.size - remaining, cost=lot.cost - taken))
            remaining = _ZERO
    return basis, tuple(kept)


def _sell_average(lots: tuple[OpenLot, ...], size: Decimal) -> tuple[Decimal, tuple[OpenLot, ...]]:
    """Match the sell at the pool's average cost; return `(basis removed, remaining pool)`.

    The pool is kept as one lot, so the average cost does not change on a sell.
    """
    pool_size = sum((lot.size for lot in lots), _ZERO)
    pool_cost = sum((lot.cost for lot in lots), _ZERO)

    if size == pool_size:
        return pool_cost, ()
    basis = pool_cost * size / pool_size
    pool = OpenLot(
        trade_id=lots[-1].trade_id,
        trade_time=lots[-1].trade_time,
        size=pool_size - size,
        cost=pool_cost - basis,
    )
    return basis, (pool,)


def _summarize(
    product_id: ProductId,
    book: _Book,
    method: CostBasisMethod,
    fee_mode: FeeMode,
    market_price: Decimal | None,
    fill_count: int,
) -> PnlSummary:
    size = book.size
    cost = book.cost
    market_value = market_price * size if market_price is not None else None
    unrealized = market_value - cost if market_value is not None else None
    return PnlSummary(
        product_id=product_id,
        method=method,
        fee_mode=fee_mode,
        position_size=size,
        cost_basis=_money(cost),
        average_cost=_money(cost / size) if size > 0 else None,
        realized_pnl=_money(book.realized),
        fees_paid=_money(book.fees),
        market_price=market_price,
        market_value=_money(market_value) if market_value is not None else None,
        unrealized_pnl=_money(unrealized) if unrealized is not None else None,
        fill_count=fill_count,
        open_lots=(
            [replace(lot, cost=_money(lot.cost)) for lot in book.lots]
            if method is CostBasisMethod.FIFO
            else []
        ),
    )


def _money(value: Decimal) -> Decimal:
    """Round to `PNL_MONEY_STEP` and drop trailing zeros (`47.50000000` -> `47.5`)."""
    return value.quantize(PNL_MONEY_STEP, rounding=ROUND_HALF_EVEN).normalize()
