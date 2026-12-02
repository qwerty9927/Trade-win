"""Live market WebSocket endpoint tests (Starlette `TestClient`, `FakeFeed`)."""

from datetime import UTC, datetime
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from application.ports.market_feed import FeedState, FeedStatus, TradeEvent
from conftest import API, FakeFeed, FakeMarketDataProvider, build_test_app
from domain.entities.market import Trade
from domain.value_objects.product_id import ProductId

ORIGIN = {"origin": "http://localhost:3000"}
BTC = ProductId.parse("BTC-USD")


def test_streams_snapshot_status_and_trades() -> None:
    trade = Trade(
        BTC,
        42,
        datetime(2026, 11, 29, 12, 0, 1, 500000, tzinfo=UTC),
        Decimal("59000.10"),
        Decimal("0.25"),
        "sell",
    )
    feed = FakeFeed(script=[FeedStatus(FeedState.LIVE), TradeEvent(trade)])
    client = TestClient(build_test_app(feed=feed))

    with client.websocket_connect(_url("btc-usd"), headers=ORIGIN) as ws:
        snapshot = ws.receive_json()
        status = ws.receive_json()
        received = ws.receive_json()

    assert snapshot == {"type": "status", "state": "connecting"}
    assert status == {"type": "status", "state": "live"}
    assert received == {
        "type": "trade",
        "product_id": "BTC-USD",
        "trade_id": 42,
        "time": "2026-11-29T12:00:01.500000Z",
        "price": "59000.10",
        "size": "0.25",
        "side": "sell",
    }
    assert feed.product_sets[0] == frozenset({BTC})
    assert feed.product_sets[-1] == frozenset()


def test_rejects_missing_or_foreign_origin() -> None:
    assert _close_code({}, _url(), {}) == 1008
    assert _close_code({}, _url(), {"origin": "https://evil.example"}) == 1008


def test_rejects_malformed_and_unknown_markets() -> None:
    assert _close_code({}, _url("BTCUSD"), ORIGIN) == 1008
    assert _close_code({}, _url("DOGE-JPY"), ORIGIN) == 4404


def test_market_catalogue_outage_closes_with_internal_error() -> None:
    kwargs: dict[str, object] = {"provider": FakeMarketDataProvider(failing=True)}

    assert _close_code(kwargs, _url(), ORIGIN) == 1011


def test_viewer_limit_closes_with_try_again_later() -> None:
    client = TestClient(build_test_app(max_viewers=1))

    with client.websocket_connect(_url(), headers=ORIGIN) as first:
        first.receive_json()
        with (
            pytest.raises(WebSocketDisconnect) as closed,
            client.websocket_connect(_url("ETH-USD"), headers=ORIGIN) as second,
        ):
            second.receive_text()

    assert closed.value.code == 1013


def _url(product_id: str = "BTC-USD") -> str:
    return f"{API}/ws/markets/{product_id}"


def _close_code(app_kwargs: dict[str, object], url: str, headers: dict[str, str]) -> int:
    client = TestClient(build_test_app(**app_kwargs))  # type: ignore[arg-type]

    with (
        pytest.raises(WebSocketDisconnect) as closed,
        client.websocket_connect(url, headers=headers) as ws,
    ):
        ws.receive_text()  # rejections accept then close, so the code reaches the client

    return closed.value.code
