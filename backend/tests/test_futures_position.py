"""Unit tests for the USDⓈ-M futures net position calculator and its value objects."""

from dataclasses import replace
from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest

from domain.entities.futures_fill import FuturesFill, NewFuturesFill
from domain.entities.futures_position import PositionSide
from domain.errors import ValidationError
from domain.services.futures_position import compute_futures_position
from domain.value_objects.exit_levels import ExitLevels
from domain.value_objects.leverage import Leverage
from domain.value_objects.product_id import ProductId
from domain.value_objects.trade import TradeId, TradeSide, TradeType

BTC = ProductId.parse("BTC-USDT")
T0 = datetime(2026, 12, 1, tzinfo=UTC)


def _fill(
    trade_id: str,
    side: str,
    size: str,
    price: str,
    *,
    minute: int,
    fee: str = "0",
    leverage: int = 10,
    trade_type: TradeType = TradeType.FILL,
    original: str | None = None,
) -> FuturesFill:
    return FuturesFill(
        trade_id=TradeId(trade_id),
        product_id=BTC,
        side=TradeSide(side),
        price=Decimal(price),
        size=Decimal(size),
        commission=Decimal(fee),
        leverage=Leverage(leverage),
        trade_time=T0 + timedelta(minutes=minute),
        trade_type=trade_type,
        original_trade_id=TradeId(original) if original is not None else None,
        created_at=T0,
    )


def test_no_fills_is_a_flat_position() -> None:
    # Act
    position = compute_futures_position(BTC, [])

    # Assert
    assert position.side is PositionSide.FLAT
    assert position.size == 0
    assert position.entry_price is None
    assert position.leverage is None
    assert position.realized_pnl == 0
    assert position.fees_paid == 0
    assert position.fill_count == 0


def test_buy_opens_a_long_at_the_fill_price() -> None:
    position = compute_futures_position(BTC, [_fill("a", "BUY", "2", "100", minute=0)])

    assert position.side is PositionSide.LONG
    assert position.size == Decimal("2")
    assert position.entry_price == Decimal("100")
    assert position.leverage == Leverage(10)
    assert position.fill_count == 1


def test_sell_opens_a_short() -> None:
    position = compute_futures_position(BTC, [_fill("a", "SELL", "1", "100", minute=0)])

    assert position.side is PositionSide.SHORT
    assert position.size == Decimal("1")
    assert position.entry_price == Decimal("100")


def test_adding_to_a_position_averages_the_entry() -> None:
    fills = [
        _fill("a", "BUY", "1", "100", minute=0),
        _fill("b", "BUY", "2", "101", minute=1),
    ]

    position = compute_futures_position(BTC, fills)

    assert position.size == Decimal("3")
    # (100 + 202) / 3, rounded to 8 decimals.
    assert position.entry_price == Decimal("100.66666667")


def test_partial_reduce_realizes_pnl_and_keeps_the_entry() -> None:
    fills = [
        _fill("a", "BUY", "2", "100", minute=0),
        _fill("b", "SELL", "1", "120", minute=1),
    ]

    position = compute_futures_position(BTC, fills)

    assert position.side is PositionSide.LONG
    assert position.size == Decimal("1")
    assert position.entry_price == Decimal("100")
    assert position.realized_pnl == Decimal("20")


def test_full_close_leaves_a_flat_position_with_realized_loss() -> None:
    fills = [
        _fill("a", "BUY", "1", "100", minute=0),
        _fill("b", "SELL", "1", "90", minute=1),
    ]

    position = compute_futures_position(BTC, fills)

    assert position.side is PositionSide.FLAT
    assert position.size == 0
    assert position.entry_price is None
    assert position.realized_pnl == Decimal("-10")


def test_short_profits_when_the_price_falls() -> None:
    fills = [
        _fill("a", "SELL", "2", "100", minute=0),
        _fill("b", "BUY", "2", "80", minute=1),
    ]

    position = compute_futures_position(BTC, fills)

    assert position.side is PositionSide.FLAT
    assert position.realized_pnl == Decimal("40")


def test_fill_past_zero_flips_and_opens_the_rest_at_its_price() -> None:
    fills = [
        _fill("a", "BUY", "1", "100", minute=0),
        _fill("b", "SELL", "3", "110", minute=1),
    ]

    position = compute_futures_position(BTC, fills)

    assert position.side is PositionSide.SHORT
    assert position.size == Decimal("2")
    assert position.entry_price == Decimal("110")
    assert position.realized_pnl == Decimal("10")


def test_fees_are_summed_and_subtracted_from_realized_pnl() -> None:
    fills = [
        _fill("a", "BUY", "1", "100", minute=0, fee="0.05"),
        _fill("b", "SELL", "1", "110", minute=1, fee="0.055"),
    ]

    position = compute_futures_position(BTC, fills)

    assert position.fees_paid == Decimal("0.105")
    assert position.realized_pnl == Decimal("9.895")


def test_fee_of_an_open_position_is_already_realized() -> None:
    position = compute_futures_position(BTC, [_fill("a", "BUY", "1", "100", minute=0, fee="0.04")])

    assert position.realized_pnl == Decimal("-0.04")
    assert position.entry_price == Decimal("100")


def test_leverage_is_the_latest_fills() -> None:
    fills = [
        _fill("a", "BUY", "1", "100", minute=0, leverage=5),
        _fill("b", "BUY", "1", "100", minute=1, leverage=20),
    ]

    assert compute_futures_position(BTC, fills).leverage == Leverage(20)


def test_fills_are_replayed_in_trade_time_order() -> None:
    fills = [
        _fill("b", "SELL", "1", "120", minute=1),
        _fill("a", "BUY", "1", "100", minute=0),
    ]

    position = compute_futures_position(BTC, fills)

    assert position.side is PositionSide.FLAT
    assert position.realized_pnl == Decimal("20")


def test_reversal_removes_the_fill_it_names() -> None:
    fills = [
        _fill("a", "BUY", "1", "100", minute=0),
        _fill("b", "BUY", "1", "200", minute=1),
        _fill("r", "BUY", "1", "200", minute=2, trade_type=TradeType.REVERSAL, original="b"),
    ]

    position = compute_futures_position(BTC, fills)

    assert position.size == Decimal("1")
    assert position.entry_price == Decimal("100")
    assert position.fill_count == 1


def test_correction_replaces_the_named_fills_trade_data() -> None:
    fills = [
        _fill("a", "BUY", "1", "100", minute=0),
        _fill("c", "SELL", "2", "90", minute=1, trade_type=TradeType.CORRECTION, original="a"),
    ]

    position = compute_futures_position(BTC, fills)

    assert position.side is PositionSide.SHORT
    assert position.size == Decimal("2")
    assert position.entry_price == Decimal("90")


@pytest.mark.parametrize("raw", [1, 10, 125])
def test_leverage_accepts_1_to_125(raw: int) -> None:
    assert Leverage.parse(raw).value == raw


@pytest.mark.parametrize("raw", [0, -1, 126])
def test_leverage_rejects_values_out_of_range(raw: int) -> None:
    with pytest.raises(ValidationError, match="leverage"):
        Leverage.parse(raw)


def test_same_trade_as_compares_leverage_too() -> None:
    stored = _fill("a", "BUY", "1", "100", minute=0, leverage=10)
    replay = NewFuturesFill(
        trade_id=stored.trade_id,
        product_id=stored.product_id,
        side=stored.side,
        price=stored.price,
        size=stored.size,
        commission=stored.commission,
        leverage=Leverage(10),
        trade_time=stored.trade_time,
    )

    assert stored.same_trade_as(replay)
    assert not stored.same_trade_as(
        NewFuturesFill(
            trade_id=replay.trade_id,
            product_id=replay.product_id,
            side=replay.side,
            price=replay.price,
            size=replay.size,
            commission=replay.commission,
            leverage=Leverage(20),
            trade_time=replay.trade_time,
        )
    )


@pytest.mark.parametrize(
    ("side", "take_profit", "stop_loss"),
    [("BUY", "110", "95"), ("SELL", "90", "105")],
)
def test_exit_levels_accept_take_profit_and_stop_loss_on_the_right_sides(
    side: str, take_profit: str, stop_loss: str
) -> None:
    levels = ExitLevels.parse(
        TradeSide(side), Decimal("100"), Decimal(take_profit), Decimal(stop_loss)
    )

    assert levels == ExitLevels(Decimal(take_profit), Decimal(stop_loss))


def test_exit_levels_are_optional_as_a_pair() -> None:
    assert ExitLevels.parse(TradeSide.BUY, Decimal("100"), None, None) is None

    with pytest.raises(ValidationError, match="both"):
        ExitLevels.parse(TradeSide.BUY, Decimal("100"), Decimal("110"), None)


@pytest.mark.parametrize(
    ("side", "take_profit", "stop_loss", "message"),
    [
        ("BUY", "90", "95", "take_profit: must be above the price for a BUY"),
        ("BUY", "110", "100", "stop_loss: must be below the price for a BUY"),
        ("SELL", "110", "105", "take_profit: must be below the price for a SELL"),
        ("SELL", "90", "95", "stop_loss: must be above the price for a SELL"),
        ("BUY", "110", "0", "stop_loss: must be a finite decimal greater than 0"),
    ],
)
def test_exit_levels_reject_levels_on_the_wrong_side(
    side: str, take_profit: str, stop_loss: str, message: str
) -> None:
    with pytest.raises(ValidationError, match=message):
        ExitLevels.parse(TradeSide(side), Decimal("100"), Decimal(take_profit), Decimal(stop_loss))


def test_exit_levels_do_not_change_the_position() -> None:
    plain = _fill("a", "BUY", "1", "100", minute=0)
    with_levels = replace(plain, exit_levels=ExitLevels(Decimal("120"), Decimal("90")))

    assert compute_futures_position(BTC, [plain]) == compute_futures_position(BTC, [with_levels])
