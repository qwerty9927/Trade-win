"""Tests for Coinbase ws-feed message parsing against captured live messages."""

import json
from datetime import UTC, datetime
from decimal import Decimal

from application.ports.market_feed import TickerEvent, TradeEvent
from conftest import load_fixture_text
from domain.value_objects.product_id import ProductId
from infrastructure.external.coinbase.wire_ws import (
    error_reason,
    parse_message,
    subscription_message,
)


def _fixture(name: str) -> object:
    return json.loads(load_fixture_text(name))


def test_match_and_last_match_become_trades() -> None:
    for name in ("ws_match.json",):
        event = parse_message(_fixture(name))

        assert isinstance(event, TradeEvent), name
        assert event.trade.product_id == ProductId.parse("BTC-USD")
        assert event.trade.side in {"buy", "sell"}
        assert event.trade.price > 0
        assert event.trade.time.tzinfo == UTC


def test_ticker_becomes_ticker_event() -> None:
    event = parse_message(_fixture("ws_ticker.json"))

    assert isinstance(event, TickerEvent)
    assert event.ticker.price == Decimal("59007.43")
    assert event.ticker.open_24h == Decimal("59176.49")


def test_heartbeat_subscriptions_and_unknown_types_are_ignored() -> None:
    for payload in (
        _fixture("ws_heartbeat.json"),
        _fixture("ws_subscriptions.json"),
        _fixture("ws_last_match.json"),
        {"type": "l2update"},
        "not an object",
    ):
        assert parse_message(payload) is None


def test_malformed_trades_are_skipped() -> None:
    base = {
        "type": "match",
        "trade_id": 1,
        "product_id": "BTC-USD",
        "price": "1",
        "size": "1",
        "side": "buy",
        "time": "2026-11-29T11:53:50.000000Z",
    }
    for bad in (
        {"trade_id": True},
        {"trade_id": -1},
        {"side": "short"},
        {"price": "NaN"},
        {"product_id": "BTCUSD"},
        {"time": "2026-11-29T11:53:50"},
        {"time": 1_795_937_000},
    ):
        assert parse_message({**base, **bad}) is None, bad

    parsed = parse_message(base)
    assert isinstance(parsed, TradeEvent)
    assert parsed.trade.time == datetime(2026, 11, 29, 11, 53, 50, tzinfo=UTC)


def test_error_reason_and_subscription_frames() -> None:
    btc, eth = ProductId.parse("BTC-USD"), ProductId.parse("ETH-USD")

    assert error_reason({"type": "error", "reason": "bad product"}) == "bad product"
    assert error_reason({"type": "match"}) is None
    assert json.loads(subscription_message([eth, btc])) == {
        "type": "subscribe",
        "product_ids": ["BTC-USD", "ETH-USD"],
        "channels": ["matches", "ticker", "heartbeat"],
    }
    assert json.loads(subscription_message([btc], subscribe=False))["type"] == "unsubscribe"
