"""HTTP tests for `/health`, 404 fallback, CORS headers, and bootstrap lifespan."""

import logging

import httpx
import pytest
import uvicorn.importer

import main as app_main
from config.settings import Settings
from conftest import API, build_test_app, send_request


class _FakeMongoClient:
    def __init__(self) -> None:
        self.closed = False

    def get_database(self, _name: str) -> object:
        return object()

    async def close(self) -> None:
        self.closed = True


class _FailingCoinbaseClient:
    async def aclose(self) -> None:
        raise RuntimeError("coinbase close failed")


class _LoggingSpy:
    def __init__(self) -> None:
        self.called = False

    def __call__(self, **_kwargs: object) -> None:
        self.called = True


async def test_health_is_ok_when_database_is_up() -> None:
    status_code, body = await send_request(build_test_app(database_up=True), "GET", f"{API}/health")

    assert status_code == 200
    assert body["success"] is True
    assert body["data"]["database"] == "up"


async def test_health_is_degraded_when_database_is_down() -> None:
    app = build_test_app(database_up=False)
    status_code, body = await send_request(app, "GET", f"{API}/health")

    assert status_code == 503
    assert body["success"] is False
    assert body["data"]["status"] == "degraded"
    assert body["error"] == "Database unreachable"


async def test_unknown_route_returns_enveloped_404() -> None:
    status_code, body = await send_request(build_test_app(database_up=True), "GET", "/nope")

    assert status_code == 404
    assert body["success"] is False
    assert body["error"] == "Route not found"


async def test_cors_allows_configured_origin_without_credentials() -> None:
    app = build_test_app(database_up=True)
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        response = await client.get(
            f"{API}/health",
            headers={"Origin": "http://localhost:3000"},
        )

    assert response.headers.get("access-control-allow-origin") == "http://localhost:3000"
    assert response.headers.get("access-control-allow-credentials") is None


def test_uvicorn_import_target_resolves_app() -> None:
    imported = uvicorn.importer.import_from_string("main:app")
    assert imported.title == "Trade-win API"


async def test_method_not_allowed_preserves_allow_header() -> None:
    app = build_test_app(database_up=True)
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        response = await client.post(f"{API}/health")

    assert response.status_code == 405
    assert response.json()["success"] is False
    assert response.headers.get("allow")


async def test_lifespan_closes_mongo_even_when_coinbase_aclose_fails(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fake_mongo = _FakeMongoClient()
    monkeypatch.setattr(app_main, "create_client", lambda _settings: fake_mongo)
    monkeypatch.setattr(app_main, "get_database", lambda client, _settings: client.get_database(""))
    monkeypatch.setattr(app_main, "try_ensure_indexes", _noop_indexes)
    monkeypatch.setattr(
        app_main,
        "CoinbaseClient",
        lambda *_args, **_kwargs: _FailingCoinbaseClient(),
    )

    fastapi_app = app_main.create_production_app(Settings.from_lookup(lambda _key: None))
    with pytest.raises(RuntimeError, match="coinbase close failed"):
        async with app_main._app_lifespan(fastapi_app):
            pass

    assert fake_mongo.closed is True


def test_create_production_app_does_not_mutate_root_logging(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    spy = _LoggingSpy()
    monkeypatch.setattr(logging, "basicConfig", spy)
    app_main.create_production_app(Settings.from_lookup(lambda _key: None))
    assert spy.called is False


async def _noop_indexes(_db: object) -> bool:
    return True
