"""Drawing HTTP API tests backed by the in-memory repository fake."""

from typing import Any

from fastapi import FastAPI

from api.routes import create_app
from api.state import AppState
from application.services.drawing_service import DrawingService
from application.services.live_market_hub import LiveMarketHub
from application.services.market_service import MarketService
from application.services.watchlist_service import WatchlistService
from application.use_cases.create_drawing import CreateDrawing
from application.use_cases.create_watchlist import CreateWatchlist
from conftest import (
    API,
    FakeFeed,
    FakeHealth,
    FakeMarketDataProvider,
    InMemoryWatchlistRepository,
    build_test_app,
    fill_state,
    futures_fill_state,
    send_request,
)
from domain.entities.drawing import Drawing, DrawingChanges, NewDrawing
from domain.value_objects.interval import Interval
from domain.value_objects.product_id import ProductId
from shared.errors import DatabaseError


class _BrokenDrawingRepository:
    async def list_for_product(
        self,
        product_id: ProductId,
        interval: Interval | None,
        skip: int,
        limit: int,
    ) -> tuple[list[Drawing], int]:
        raise DatabaseError("secret mongo uri")

    async def get(self, drawing_id: str) -> Drawing | None:
        raise DatabaseError("secret")

    async def create(self, new: NewDrawing) -> Drawing:
        raise DatabaseError("secret")

    async def update(self, drawing_id: str, changes: DrawingChanges) -> Drawing | None:
        raise DatabaseError("secret")

    async def delete(self, drawing_id: str) -> bool:
        raise DatabaseError("secret")

    async def delete_for_product(self, product_id: ProductId) -> int:
        raise DatabaseError("secret")

    async def set_visibility_for_product(self, product_id: ProductId, visible: bool) -> int:
        raise DatabaseError("secret")


async def test_create_and_list_drawing_roundtrip() -> None:
    app = build_test_app()
    created = await _create_drawing(
        app,
        {
            "product_id": " btc-usd ",
            "tool": "TRENDLINE",
            "anchors": [
                {"time": 1_700_000_000, "price": "59320.50"},
                {"time": 1_700_003_600, "price": "60100.25"},
            ],
            "style": {
                "color": "#2962FF",
                "line_width": 2,
                "line_style": "solid",
                "fill_color": "#2962FF",
                "fill_opacity": 0.25,
            },
            "label": "  Breakout trend  ",
        },
    )

    assert created["product_id"] == "BTC-USD"
    assert created["interval"] is None
    assert created["tool"] == "trendline"
    assert created["anchors"][0]["price"] == "59320.50"
    assert created["style"]["color"] == "#2962ff"
    assert created["label"] == "Breakout trend"
    assert created["locked"] is False
    assert created["visible"] is True

    status_code, body = await send_request(app, "GET", f"{API}/drawings?product_id=btc-usd")
    assert status_code == 200
    assert body["success"] is True
    assert len(body["data"]) == 1
    assert body["meta"] == {"total": 1, "page": 1, "limit": 100}


async def test_list_filters_by_product_and_keeps_symbol_wide_drawings() -> None:
    app = build_test_app()
    await _create_drawing(
        app,
        {
            "product_id": "BTC-USD",
            "interval": None,
            "tool": "horizontal_line",
            "anchors": [{"time": 1_700_000_000, "price": "60000"}],
        },
    )
    await _create_drawing(
        app,
        {
            "product_id": "BTC-USD",
            "interval": "1h",
            "tool": "vertical_line",
            "anchors": [{"time": 1_700_003_600, "price": "60000"}],
        },
    )
    await _create_drawing(
        app,
        {
            "product_id": "ETH-USD",
            "tool": "trendline",
            "anchors": [
                {"time": 1_700_000_000, "price": "3000"},
                {"time": 1_700_003_600, "price": "3100"},
            ],
        },
    )

    _, btc_15m = await send_request(app, "GET", f"{API}/drawings?product_id=BTC-USD&interval=15m")
    _, btc_1h = await send_request(app, "GET", f"{API}/drawings?product_id=BTC-USD&interval=1h")

    assert len(btc_15m["data"]) == 1
    assert btc_15m["data"][0]["tool"] == "horizontal_line"
    assert len(btc_1h["data"]) == 2


async def test_patch_updates_style_anchors_flags_and_clears_label() -> None:
    app = build_test_app()
    created = await _create_drawing(
        app,
        {
            "product_id": "BTC-USD",
            "tool": "text",
            "anchors": [{"time": 1_700_000_000, "price": "59000"}],
            "label": "Support",
        },
    )
    drawing_id = created["id"]

    status_code, updated_body = await send_request(
        app,
        "PATCH",
        f"{API}/drawings/{drawing_id}",
        {
            "anchors": [{"time": 1_700_007_200, "price": "59500.75"}],
            "style": {
                "color": "#ef5350",
                "line_width": 4,
                "line_style": "dashed",
                "fill_color": None,
                "fill_opacity": None,
            },
            "label": None,
            "locked": True,
            "visible": False,
        },
    )
    assert status_code == 200
    updated = updated_body["data"]
    assert updated["anchors"] == [{"time": 1_700_007_200, "price": "59500.75"}]
    assert updated["style"]["color"] == "#ef5350"
    assert updated["style"]["line_width"] == 4
    assert updated["style"]["line_style"] == "dashed"
    assert updated["label"] is None
    assert updated["locked"] is True
    assert updated["visible"] is False


async def test_delete_single_and_clear_by_product() -> None:
    app = build_test_app()
    d1 = await _create_drawing(
        app,
        {
            "product_id": "BTC-USD",
            "tool": "ray",
            "anchors": [
                {"time": 1_700_000_000, "price": "59000"},
                {"time": 1_700_003_600, "price": "59500"},
            ],
        },
    )
    await _create_drawing(
        app,
        {
            "product_id": "BTC-USD",
            "tool": "fib_retracement",
            "anchors": [
                {"time": 1_700_000_000, "price": "58000"},
                {"time": 1_700_003_600, "price": "60000"},
            ],
        },
    )

    del_status, del_body = await send_request(app, "DELETE", f"{API}/drawings/{d1['id']}")
    assert del_status == 204
    assert del_body is None

    get_status, _ = await send_request(app, "GET", f"{API}/drawings/{d1['id']}")
    assert get_status == 404

    clear_status, clear_body = await send_request(
        app, "DELETE", f"{API}/drawings?product_id=BTC-USD"
    )
    assert clear_status == 200
    assert clear_body["data"] == {"deleted": 1}


async def test_bulk_visibility_updates_only_matching_product() -> None:
    app = build_test_app()
    btc_1 = await _create_drawing(
        app,
        {
            "product_id": "BTC-USD",
            "tool": "horizontal_line",
            "anchors": [{"time": 1_700_000_000, "price": "60000"}],
        },
    )
    btc_2 = await _create_drawing(
        app,
        {
            "product_id": "BTC-USD",
            "tool": "vertical_line",
            "anchors": [{"time": 1_700_003_600, "price": "60000"}],
        },
    )
    eth_1 = await _create_drawing(
        app,
        {
            "product_id": "ETH-USD",
            "tool": "horizontal_line",
            "anchors": [{"time": 1_700_000_000, "price": "3000"}],
        },
    )

    hide_status, hide_body = await send_request(
        app,
        "PATCH",
        f"{API}/drawings?product_id=btc-usd",
        {"visible": False},
    )
    assert hide_status == 200
    assert hide_body["data"] == {"updated": 2, "visible": False}

    _, btc_list = await send_request(app, "GET", f"{API}/drawings?product_id=BTC-USD")
    _, eth_list = await send_request(app, "GET", f"{API}/drawings?product_id=ETH-USD")
    assert {item["id"]: item["visible"] for item in btc_list["data"]} == {
        btc_1["id"]: False,
        btc_2["id"]: False,
    }
    assert {item["id"]: item["visible"] for item in eth_list["data"]} == {eth_1["id"]: True}

    show_status, show_body = await send_request(
        app,
        "PATCH",
        f"{API}/drawings?product_id=BTC-USD",
        {"visible": True},
    )
    assert show_status == 200
    assert show_body["data"] == {"updated": 2, "visible": True}

    _, btc_after = await send_request(app, "GET", f"{API}/drawings?product_id=BTC-USD")
    assert all(item["visible"] is True for item in btc_after["data"])


async def test_bulk_visibility_rejects_invalid_product_and_extra_fields() -> None:
    app = build_test_app()

    bad_product_status, _ = await send_request(
        app,
        "PATCH",
        f"{API}/drawings?product_id=bad",
        {"visible": False},
    )
    extra_field_status, _ = await send_request(
        app,
        "PATCH",
        f"{API}/drawings?product_id=BTC-USD",
        {"visible": False, "locked": True},
    )

    assert bad_product_status == 422
    assert extra_field_status == 422


async def test_rejects_invalid_drawing_payloads_with_422_envelope() -> None:
    app = build_test_app()

    status_code, body = await send_request(
        app,
        "POST",
        f"{API}/drawings",
        {
            "product_id": "bad",
            "tool": "unknown_tool",
            "anchors": [],
            "style": {"color": "red", "line_width": 99, "line_style": "wavy"},
        },
    )

    assert status_code == 422
    assert body["success"] is False
    error = body["error"]
    assert "product_id:" in error
    assert "tool:" in error
    assert "anchors:" in error
    assert "style.color:" in error


async def test_database_error_returns_503_without_internals() -> None:
    watchlist_repo = InMemoryWatchlistRepository()
    broken_repo = _BrokenDrawingRepository()
    app = create_app(
        AppState(
            live=LiveMarketHub(FakeFeed(), max_viewers=10),
            markets=MarketService(FakeMarketDataProvider(), ttl_secs=60.0),
            watchlists=WatchlistService(watchlist_repo),
            create_watchlist=CreateWatchlist(watchlist_repo),
            drawings=DrawingService(broken_repo),
            create_drawing=CreateDrawing(broken_repo),
            **fill_state(),
            **futures_fill_state(),
            database_health=FakeHealth(up=False),
        ),
        ["http://localhost:3000"],
    )

    status_code, body = await send_request(app, "GET", f"{API}/drawings?product_id=BTC-USD")
    assert status_code == 503
    assert body == {
        "success": False,
        "data": None,
        "error": "Database unavailable",
        "meta": None,
    }

    patch_status, patch_body = await send_request(
        app, "PATCH", f"{API}/drawings?product_id=BTC-USD", {"visible": False}
    )
    assert patch_status == 503
    assert patch_body == {
        "success": False,
        "data": None,
        "error": "Database unavailable",
        "meta": None,
    }


async def _create_drawing(app: FastAPI, payload: dict[str, Any]) -> dict[str, Any]:
    status_code, body = await send_request(app, "POST", f"{API}/drawings", payload)
    assert status_code == 201, body
    data: dict[str, Any] = body["data"]
    return data
