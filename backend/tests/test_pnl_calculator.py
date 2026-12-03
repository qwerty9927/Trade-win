"""Unit tests for the trade journal P&L calculator (FIFO / average cost, fee modes)."""

from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest

from domain.entities.fill import Fill
from domain.errors import ConflictError
from domain.services.fill_ledger import effective_fills
from domain.services.pnl_calculator import compute_pnl
from domain.value_objects.pnl_settings import CostBasisMethod, FeeMode
from domain.value_objects.product_id import ProductId
from domain.value_objects.trade import TradeId, TradeSide, TradeType

BTC = ProductId.parse("BTC-USD")
T0 = datetime(2026, 11, 1, tzinfo=UTC)
FIFO = CostBasisMethod.FIFO
AVERAGE = CostBasisMethod.AVERAGE


def _fill(
    trade_id: str,
    side: str,
    size: str,
    price: str,
    *,
    minute: int,
    fee: str = "0",
    trade_type: TradeType = TradeType.FILL,
    original: str | None = None,
) -> Fill:
    return Fill(
        trade_id=TradeId(trade_id),
        product_id=BTC,
        side=TradeSide(side),
        price=Decimal(price),
        size=Decimal(size),
        commission=Decimal(fee),
        trade_time=T0 + timedelta(minutes=minute),
        trade_type=trade_type,
        original_trade_id=TradeId(original) if original is not None else None,
        created_at=T0,
    )


def _pnl(
    fills: list[Fill],
    method: CostBasisMethod,
    fee_mode: FeeMode = FeeMode.IN_BASIS,
    market: str | None = None,
) -> tuple[Decimal, Decimal, Decimal, Decimal | None]:
    summary = compute_pnl(
        BTC, fills, method, fee_mode, Decimal(market) if market is not None else None
    )
    return (
        summary.position_size,
        summary.cost_basis,
        summary.realized_pnl,
        summary.unrealized_pnl,
    )


PARTIAL_SELL = [
    _fill("b1", "BUY", "1", "100", minute=0),
    _fill("b2", "BUY", "1", "200", minute=1),
    _fill("s1", "SELL", "1.5", "300", minute=2),
]


def test_partial_sell_fifo_consumes_oldest_lot_then_part_of_next() -> None:
    # basis = 1 x 100 + 0.5 x 200 = 200; proceeds 450; remaining 0.5 @ 200 = 100
    summary = compute_pnl(BTC, PARTIAL_SELL, FIFO, FeeMode.IN_BASIS, Decimal("250"))

    assert summary.position_size == Decimal("0.5")
    assert summary.cost_basis == Decimal("100")
    assert summary.average_cost == Decimal("200")
    assert summary.realized_pnl == Decimal("250")
    assert summary.market_value == Decimal("125")
    assert summary.unrealized_pnl == Decimal("25")
    assert [(lot.trade_id.value, lot.size, lot.cost) for lot in summary.open_lots] == [
        ("b2", Decimal("0.5"), Decimal("100"))
    ]


def test_partial_sell_average_uses_running_average_cost() -> None:
    # avg 150; basis 1.5 x 150 = 225; realized 225; remaining 0.5 @ 150 = 75
    summary = compute_pnl(BTC, PARTIAL_SELL, AVERAGE, FeeMode.IN_BASIS, Decimal("250"))

    assert summary.cost_basis == Decimal("75")
    assert summary.average_cost == Decimal("150")
    assert summary.realized_pnl == Decimal("225")
    assert summary.unrealized_pnl == Decimal("50")
    assert summary.open_lots == []


FEES = [
    _fill("b1", "BUY", "2", "100", minute=0, fee="2"),
    _fill("s1", "SELL", "1", "150", minute=1, fee="1.5"),
]


def test_fees_in_basis_raise_cost_and_reduce_proceeds() -> None:
    # lot cost 202 (avg 101); sell nets 148.5 against 101 basis
    summary = compute_pnl(BTC, FEES, FIFO, FeeMode.IN_BASIS, Decimal("150"))

    assert summary.cost_basis == Decimal("101")
    assert summary.average_cost == Decimal("101")
    assert summary.realized_pnl == Decimal("47.5")
    assert summary.unrealized_pnl == Decimal("49")
    assert summary.fees_paid == Decimal("3.5")


def test_fees_realized_stay_out_of_basis_and_book_as_losses() -> None:
    # Kraken style: -2 (buy fee) + (150 - 100 - 1.5) = 46.5; basis stays 100
    summary = compute_pnl(BTC, FEES, FIFO, FeeMode.REALIZED, Decimal("150"))

    assert summary.cost_basis == Decimal("100")
    assert summary.average_cost == Decimal("100")
    assert summary.realized_pnl == Decimal("46.5")
    assert summary.unrealized_pnl == Decimal("50")
    assert summary.fees_paid == Decimal("3.5")


def test_open_buy_with_realized_fee_mode_shows_fee_as_realized_loss() -> None:
    fills = [_fill("b1", "BUY", "1", "100", minute=0, fee="0.6")]

    _, cost, realized, _ = _pnl(fills, FIFO, FeeMode.REALIZED)

    assert cost == Decimal("100")
    assert realized == Decimal("-0.6")


# Short-term mix: lots bought at different prices, sells interleaved, entered out of order.
MIXED_LOTS = [
    _fill("s2", "SELL", "1.5", "120", minute=40),
    _fill("b1", "BUY", "1", "100", minute=0),
    _fill("b3", "BUY", "1", "90", minute=30),
    _fill("s1", "SELL", "2", "150", minute=20),
    _fill("b2", "BUY", "2", "130", minute=10),
]


def test_mixed_lots_fifo() -> None:
    # s1: 100 + 130 = 230 vs 300 -> +70; s2: 130 + 0.5 x 90 = 175 vs 180 -> +5
    size, cost, realized, unrealized = _pnl(MIXED_LOTS, FIFO, market="100")

    assert (size, cost, realized, unrealized) == (
        Decimal("0.5"),
        Decimal("45"),
        Decimal("75"),
        Decimal("5"),
    )


def test_mixed_lots_average() -> None:
    # avg 120 -> s1 realizes 60; buy at 90 -> avg 105 -> s2 realizes 180 - 157.5 = 22.5
    size, cost, realized, unrealized = _pnl(MIXED_LOTS, AVERAGE, market="100")

    assert (size, cost, realized, unrealized) == (
        Decimal("0.5"),
        Decimal("52.5"),
        Decimal("82.5"),
        Decimal("-2.5"),
    )


@pytest.mark.parametrize("fills", [PARTIAL_SELL, FEES, MIXED_LOTS])
def test_total_pnl_is_the_same_for_every_method_and_fee_mode(fills: list[Fill]) -> None:
    totals = set()

    for method in CostBasisMethod:
        for fee_mode in FeeMode:
            _, _, realized, unrealized = _pnl(fills, method, fee_mode, market="111.11")
            assert unrealized is not None
            totals.add(realized + unrealized)

    assert len(totals) == 1


def test_reversal_removes_the_original_fill() -> None:
    fills = [
        _fill("b1", "BUY", "1", "100", minute=0),
        _fill("b2", "BUY", "1", "200", minute=1),
        _fill("r1", "BUY", "1", "100", minute=5, trade_type=TradeType.REVERSAL, original="b1"),
    ]

    summary = compute_pnl(BTC, fills, FIFO, FeeMode.IN_BASIS)

    assert summary.position_size == Decimal("1")
    assert summary.cost_basis == Decimal("200")
    assert summary.fill_count == 1


def test_correction_replaces_values_but_keeps_original_trade_time() -> None:
    fills = [
        _fill("b1", "BUY", "1", "100", minute=0),
        _fill("b2", "BUY", "1", "200", minute=1),
        _fill("s1", "SELL", "1", "300", minute=2),
        _fill(
            "c1",
            "BUY",
            "1",
            "50",
            minute=9,
            fee="1",
            trade_type=TradeType.CORRECTION,
            original="b1",
        ),
    ]

    # b1 is now 1 @ 50 + fee 1 and stays the oldest lot, so s1 sells it.
    _, cost, realized, _ = _pnl(fills, FIFO)

    assert cost == Decimal("200")
    assert realized == Decimal("249")


def test_latest_correction_wins_and_reversal_beats_correction() -> None:
    fills = [
        _fill("b1", "BUY", "1", "100", minute=0),
        _fill("b2", "BUY", "1", "100", minute=1),
        _fill("c1", "BUY", "1", "90", minute=2, trade_type=TradeType.CORRECTION, original="b1"),
        _fill("c2", "BUY", "1", "80", minute=3, trade_type=TradeType.CORRECTION, original="b1"),
        _fill("c3", "BUY", "1", "70", minute=4, trade_type=TradeType.CORRECTION, original="b2"),
        _fill("r1", "BUY", "1", "70", minute=5, trade_type=TradeType.REVERSAL, original="b2"),
    ]

    resolved = effective_fills(fills)

    assert [(fill.trade_id.value, fill.price) for fill in resolved] == [("b1", Decimal("80"))]


def test_sell_larger_than_position_raises_conflict() -> None:
    fills = [
        _fill("b1", "BUY", "1", "100", minute=0),
        _fill("s1", "SELL", "1.0001", "110", minute=1),
    ]

    with pytest.raises(ConflictError, match="s1"):
        compute_pnl(BTC, fills, FIFO, FeeMode.IN_BASIS)


def test_full_close_leaves_zero_basis_and_no_average() -> None:
    fills = [
        _fill("b1", "BUY", "3", "100", minute=0, fee="1"),
        _fill("s1", "SELL", "1", "120", minute=1),
        _fill("s2", "SELL", "2", "90", minute=2),
    ]

    for method in CostBasisMethod:
        summary = compute_pnl(BTC, fills, method, FeeMode.IN_BASIS, Decimal("95"))

        assert summary.position_size == 0
        assert summary.cost_basis == 0
        assert summary.average_cost is None
        assert summary.realized_pnl == Decimal("-1")
        assert summary.unrealized_pnl == 0


def test_average_cost_with_repeating_decimal_is_rounded_half_even() -> None:
    fills = [
        _fill("b1", "BUY", "3", "100", minute=0, fee="1"),
        _fill("s1", "SELL", "1", "120", minute=1),
    ]

    summary = compute_pnl(BTC, fills, AVERAGE, FeeMode.IN_BASIS)

    assert summary.average_cost == Decimal("100.33333333")
    assert summary.cost_basis == Decimal("200.66666667")
    assert summary.realized_pnl == Decimal("19.66666667")


def test_no_market_price_leaves_unrealized_empty() -> None:
    summary = compute_pnl(BTC, PARTIAL_SELL, FIFO, FeeMode.IN_BASIS)

    assert summary.market_price is None
    assert summary.market_value is None
    assert summary.unrealized_pnl is None


def test_float_noise_does_not_appear_in_decimal_results() -> None:
    fills = [
        _fill("b1", "BUY", "0.3", "1", minute=0),
        _fill("s1", "SELL", "0.1", "1", minute=1),
    ]

    size, cost, realized, _ = _pnl(fills, FIFO)

    assert (size, cost, realized) == (Decimal("0.2"), Decimal("0.2"), Decimal("0"))
