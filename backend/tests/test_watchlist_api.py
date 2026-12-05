"""Watchlist HTTP API tests backed by the in-memory repository fake."""

from collections.abc import AsyncIterator
from typing import Any

import httpx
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
    InMemoryDrawingRepository,
    build_test_app,
    fill_state,
    futures_fill_state,
    send_raw_request,
    send_request,
)
from domain.entities.watchlist import NewWatchlist, Watchlist, WatchlistChanges
from shared.errors import DatabaseError


class _BrokenRepository:
    async def list_page(self, skip: int, limit: int) -> tuple[list[Watchlist], int]:
        raise DatabaseError("secret mongo connection string leaked")

    async def get(self, watchlist_id: str) -> Watchlist | None:
        raise DatabaseError("secret")

    async def create(self, new: NewWatchlist) -> Watchlist:
        raise DatabaseError("secret")

    async def update(self, watchlist_id: str, changes: WatchlistChanges) -> Watchlist | None:
        raise DatabaseError("secret")

    async def delete(self, watchlist_id: str) -> bool:
        raise DatabaseError("secret")

    async def distinct_symbols(self) -> list[str]:
        raise DatabaseError("secret")


async def test_create_normalizes_and_dedupes_symbols() -> None:
    app = build_test_app()

    data = await _create(app, "Crypto", [" btcusd ", "BITSTAMP:BTCUSD", "BTCUSD"])

    assert data["symbols"] == ["BTCUSD", "BITSTAMP:BTCUSD"]
    assert len(data["id"]) == 24


async def test_create_rejects_invalid_payload_with_envelope() -> None:
    app = build_test_app()

    status_code, body = await send_request(
        app,
        "POST",
        _url(),
        {"name": "", "symbols": ["bad symbol!"]},
    )

    assert status_code == 422
    assert body["success"] is False
    error = body["error"]
    assert "name:" in error
    assert "symbols.0:" in error


async def test_create_rejects_malformed_json_and_unknown_fields() -> None:
    app = build_test_app()

    missing_name, _ = await send_request(app, "POST", _url(), {"symbols": []})
    unknown_field, body = await send_request(app, "POST", _url(), {"name": "x", "owner": "me"})
    unknown_body_field, body_err = await send_request(
        app,
        "POST",
        _url(),
        {"name": "x", "body": 1},
    )
    malformed_json, _ = await send_raw_request(app, "POST", _url(), b"{not-json")

    assert missing_name == 422
    assert unknown_field == 422
    assert unknown_body_field == 422
    assert "body:" in body_err["error"]
    assert malformed_json == 422
    assert body["success"] is False


async def test_create_rejects_oversized_request_body() -> None:
    app = build_test_app()
    oversized = b'{"name":"x","symbols":["' + (b"A" * 300_000) + b'"]}'

    status_code, body = await send_raw_request(app, "POST", _url(), oversized)

    assert status_code == 413
    assert body == {
        "success": False,
        "data": None,
        "error": "Request body too large",
        "meta": None,
    }


async def test_create_rejects_oversized_chunked_stream_with_413() -> None:
    app = build_test_app()
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        response = await client.post(
            _url(),
            content=_oversized_body_stream(),
            headers={"Content-Type": "application/json"},
        )

    assert response.status_code == 413
    assert response.json() == {
        "success": False,
        "data": None,
        "error": "Request body too large",
        "meta": None,
    }


async def test_create_rejects_malformed_and_duplicate_content_length() -> None:
    app = build_test_app()
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        underscore_resp = await client.post(
            _url(),
            content=b'{"name":"a"}',
            headers={"Content-Type": "application/json", "Content-Length": "1_2"},
        )
        duplicate_resp = await client.post(
            _url(),
            content=b'{"name":"a"}',
            headers=[
                ("Content-Type", "application/json"),
                ("Content-Length", "12"),
                ("Content-Length", "10"),
            ],
        )
        huge_cl_resp = await client.post(
            _url(),
            content=b'{"name":"a"}',
            headers={"Content-Type": "application/json", "Content-Length": "9" * 5000},
        )

    assert underscore_resp.status_code == 400
    assert duplicate_resp.status_code == 400
    assert huge_cl_resp.status_code == 400


def test_watchlist_openapi_schema_includes_query_parameters() -> None:
    spec = build_test_app().openapi()
    params = spec["paths"][f"{API}/watchlists"]["get"].get("parameters", [])
    names = {param["name"] for param in params}
    assert {"page", "limit"}.issubset(names)


async def test_create_duplicate_name_returns_conflict() -> None:
    app = build_test_app()
    await _create(app, "Dup", [])

    status_code, body = await send_request(app, "POST", _url(), {"name": "Dup"})

    assert status_code == 409
    assert body["error"] == "Watchlist named 'Dup' already exists"


async def test_list_paginates_newest_first_with_meta() -> None:
    app = build_test_app()
    for i in range(3):
        await _create(app, f"List {i}", [])

    status_code, body = await send_request(app, "GET", _url("?page=2&limit=2"))

    assert status_code == 200
    assert len(body["data"]) == 1
    assert body["data"][0]["name"] == "List 0"
    assert body["meta"] == {"total": 3, "page": 2, "limit": 2}


async def test_list_rejects_bad_pagination() -> None:
    app = build_test_app()

    over_max, _ = await send_request(app, "GET", _url("?limit=101"))
    huge_page, _ = await send_request(app, "GET", _url("?page=10000000000000000000"))
    not_a_number, body = await send_request(app, "GET", _url("?page=abc"))

    assert over_max == 422
    assert huge_page == 422
    assert not_a_number == 422
    assert body["success"] is False


async def test_get_update_delete_roundtrip() -> None:
    app = build_test_app()
    created = await _create(app, "Crypto", ["btcusd"])
    item = _url(f"/{created['id']}")

    _, fetched = await send_request(app, "GET", item)
    assert fetched["data"]["name"] == "Crypto"

    _, patched = await send_request(app, "PATCH", item, {"symbols": ["ethusd"]})
    assert patched["data"]["symbols"] == ["ETHUSD"]
    assert patched["data"]["name"] == "Crypto"

    _, unchanged = await send_request(app, "PATCH", item, {})
    assert unchanged["data"]["symbols"] == ["ETHUSD"]

    deleted_status, deleted_body = await send_request(app, "DELETE", item)
    assert (deleted_status, deleted_body) == (204, None)
    missing_status, _ = await send_request(app, "GET", item)
    assert missing_status == 404


async def test_rename_to_taken_name_returns_conflict() -> None:
    app = build_test_app()
    await _create(app, "A", [])
    b = await _create(app, "B", [])
    item = _url(f"/{b['id']}")

    status_code, _ = await send_request(app, "PATCH", item, {"name": "A"})

    assert status_code == 409


async def test_missing_watchlist_returns_404() -> None:
    app = build_test_app()
    missing = _url("/does-not-exist")

    get_status, _ = await send_request(app, "GET", missing)
    patch_status, _ = await send_request(app, "PATCH", missing, {"name": "x"})
    delete_status, _ = await send_request(app, "DELETE", missing)

    assert get_status == 404
    assert patch_status == 404
    assert delete_status == 404


async def test_database_error_returns_enveloped_503_without_internals() -> None:
    repo = _BrokenRepository()
    drawing_repo = InMemoryDrawingRepository()
    app = create_app(
        AppState(
            live=LiveMarketHub(FakeFeed(), max_viewers=10),
            markets=MarketService(FakeMarketDataProvider(), ttl_secs=60.0),
            watchlists=WatchlistService(repo),
            create_watchlist=CreateWatchlist(repo),
            drawings=DrawingService(drawing_repo),
            create_drawing=CreateDrawing(drawing_repo),
            **fill_state(),
            **futures_fill_state(),
            database_health=FakeHealth(up=False),
        ),
        ["http://localhost:3000"],
    )

    status_code, body = await send_request(app, "GET", _url())

    assert status_code == 503
    assert body == {
        "success": False,
        "data": None,
        "error": "Database unavailable",
        "meta": None,
    }


def _url(suffix: str = "") -> str:
    return f"{API}/watchlists{suffix}"


async def _create(app: FastAPI, name: str, symbols: list[str]) -> dict[str, Any]:
    status_code, body = await send_request(
        app,
        "POST",
        _url(),
        {"name": name, "symbols": symbols},
    )
    assert status_code == 201, body
    data: dict[str, Any] = body["data"]
    return data


async def _oversized_body_stream() -> AsyncIterator[bytes]:
    yield b'{"name":"x","symbols":["'
    yield b"A" * 300_000
    yield b'"]}'
