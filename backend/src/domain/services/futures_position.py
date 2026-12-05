"""Net one-way USDⓈ-M futures position from your recorded futures fills.

Fills are replayed oldest first, with reversals and corrections applied. A fill in
the position's direction (or opening one) moves the entry to the size-weighted
average. An opposite fill realizes `(price - entry) * closed size * direction` on
the size it closes; any rest flips the position and opens at the fill's price.
Every fee is booked as realized P&L when paid. Estimates for your own tracking only.
"""

from collections.abc import Sequence
from dataclasses import dataclass
from decimal import Decimal, localcontext

from domain.constants.fill import PNL_PRECISION
from domain.entities.futures_fill import FuturesFill
from domain.entities.futures_position import FuturesPosition, PositionSide
from domain.services.fill_ledger import effective_fills
from domain.services.money import round_money
from domain.value_objects.leverage import Leverage
from domain.value_objects.product_id import ProductId
from domain.value_objects.trade import TradeSide

_ZERO = Decimal("0")


@dataclass(frozen=True, slots=True)
class _Net:
    """Running state while replaying fills; replaced, never mutated.

    `quantity` is signed: positive for long, negative for short.
    """

    quantity: Decimal = _ZERO
    entry: Decimal = _ZERO
    realized: Decimal = _ZERO
    fees: Decimal = _ZERO
    leverage: Leverage | None = None


def compute_futures_position(
    product_id: ProductId, fills: Sequence[FuturesFill]
) -> FuturesPosition:
    """Replay `fills` (reversals and corrections applied) into the net position."""
    trades = effective_fills(fills)

    with localcontext() as ctx:
        ctx.prec = PNL_PRECISION
        net = _Net()

        for fill in trades:
            net = _apply(net, fill)
        return _summarize(product_id, net, len(trades))


def _apply(net: _Net, fill: FuturesFill) -> _Net:
    signed = fill.size if fill.side is TradeSide.BUY else -fill.size
    quantity = net.quantity + signed
    realized = net.realized - fill.commission
    fees = net.fees + fill.commission

    if net.quantity == 0 or (net.quantity > 0) == (signed > 0):
        held = abs(net.quantity)
        entry = (held * net.entry + fill.size * fill.price) / (held + fill.size)
        return _Net(quantity, entry, realized, fees, fill.leverage)

    closed = min(fill.size, abs(net.quantity))
    direction = 1 if net.quantity > 0 else -1
    realized += (fill.price - net.entry) * closed * direction
    entry = _entry_after_reduce(net, quantity, fill.price)
    return _Net(quantity, entry, realized, fees, fill.leverage)


def _entry_after_reduce(net: _Net, quantity: Decimal, price: Decimal) -> Decimal:
    """Entry after an opposite fill: unchanged, reset when flat, or the price on a flip."""

    if quantity == 0:
        return _ZERO

    if (quantity > 0) == (net.quantity > 0):
        return net.entry
    return price


def _summarize(product_id: ProductId, net: _Net, fill_count: int) -> FuturesPosition:
    side = (
        PositionSide.FLAT
        if net.quantity == 0
        else PositionSide.LONG
        if net.quantity > 0
        else PositionSide.SHORT
    )
    return FuturesPosition(
        product_id=product_id,
        side=side,
        size=abs(net.quantity),
        entry_price=round_money(net.entry) if net.quantity != 0 else None,
        leverage=net.leverage,
        realized_pnl=round_money(net.realized),
        fees_paid=round_money(net.fees),
        fill_count=fill_count,
    )
