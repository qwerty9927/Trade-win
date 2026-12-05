"""Futures journal HTTP API tests (futures fills and net position) on in-memory fakes."""

from typing import Any

from fastapi import FastAPI

from conftest import API, build_test_app, send_request
from domain.entities.futures_fill import FuturesFill, FuturesFillPatch, NewFuturesFill
from domain.value_objects.product_id import ProductId
from domain.value_objects.trade import TradeId
from shared.errors import DatabaseError


class _BrokenFuturesFillRepository:
    async def get(self, trade_id: TradeId) -> FuturesFill | None:
        raise DatabaseError("secret mongo connection string")

    async def insert(self, new: NewFuturesFill) -> FuturesFill | None:
        raise DatabaseError("secret")

    async def list_page(
        self, product_id: ProductId | None, skip: int, limit: int
    ) -> tuple[list[FuturesFill], int]:
        raise DatabaseError("secret")

    async def list_for_product(self, product_id: ProductId, limit: int) -> list[FuturesFill]:
        raise DatabaseError("secret")

    async def update(self, trade_id: TradeId, patch: FuturesFillPatch) -> FuturesFill | None:
        raise DatabaseError("secret")


def _payload(trade_id: str, side: str, size: str, price: str, **extra: Any) -> dict[str, Any]:
    minute = extra.pop("minute", 0)
    return {
        "trade_id": trade_id,
        "product_id": extra.pop("product_id", "btc-usd"),
        "side": side,
        "price": price,
        "size": size,
        "commission": extra.pop("commission", "0"),
        "leverage": extra.pop("leverage", 10),
        "trade_time": f"2026-12-01T10:{minute:02d}:00.123456Z",
        **extra,
    }


async def _record(app: FastAPI, payload: dict[str, Any]) -> tuple[int, Any]:
    return await send_request(app, "POST", f"{API}/futures-fills", payload)


async def _position(app: FastAPI, product_id: str = "BTC-USD") -> tuple[int, Any]:
    return await send_request(app, "GET", f"{API}/futures-position/{product_id}")


async def test_record_futures_fill_returns_201_with_leverage() -> None:
    app = build_test_app()

    status_code, body = await _record(
        app, _payload("f-1", "sell", "0.5", "60000.10", commission="1.2", leverage=20)
    )

    assert status_code == 201
    data = body["data"]
    assert (data["trade_id"], data["product_id"], data["side"]) == ("f-1", "BTC-USD", "SELL")
    assert (data["price"], data["size"], data["commission"]) == ("60000.10", "0.5", "1.2")
    assert data["leverage"] == 20
    assert data["trade_type"] == "FILL"
    assert data["original_trade_id"] is None
    assert data["trade_time"].startswith("2026-12-01T10:00:00.123")


async def test_replay_is_idempotent_and_changed_leverage_is_409() -> None:
    app = build_test_app()
    payload = _payload("f-1", "BUY", "1", "100")

    first, _ = await _record(app, payload)
    replay, _ = await _record(app, {**payload, "price": "100.0"})
    changed, body = await _record(app, {**payload, "leverage": 5})

    assert (first, replay, changed) == (201, 200, 409)
    assert "f-1" in body["error"]


async def test_invalid_futures_fill_reports_every_field() -> None:
    app = build_test_app()

    status_code, body = await _record(
        app,
        _payload(" ", "hold", "0", "-1", commission="-1", product_id="BTCUSD", leverage=0),
    )

    assert status_code == 422
    for field in ("trade_id:", "product_id:", "side:", "price:", "size:", "commission:"):
        assert field in body["error"]
    assert "leverage:" in body["error"]


async def test_leverage_must_be_a_whole_number_from_1_to_125() -> None:
    app = build_test_app()

    too_high, high_body = await _record(app, _payload("f-1", "BUY", "1", "1", leverage=126))
    fraction, _ = await _record(app, _payload("f-2", "BUY", "1", "1", leverage=2.5))
    text, _ = await _record(app, _payload("f-3", "BUY", "1", "1", leverage="10"))
    missing_payload = _payload("f-4", "BUY", "1", "1")
    del missing_payload["leverage"]
    missing, _ = await _record(app, missing_payload)

    assert (too_high, fraction, text, missing) == (422, 422, 422, 422)
    assert "1 to 125" in high_body["error"]


async def test_adjustment_must_name_an_existing_futures_fill_of_the_same_product() -> None:
    app = build_test_app()
    await _record(app, _payload("f-1", "BUY", "1", "100"))
    # A spot fill with the same id lives in its own journal and does not count.
    await send_request(
        app,
        "POST",
        f"{API}/fills",
        {
            "trade_id": "spot-1",
            "product_id": "BTC-USD",
            "side": "BUY",
            "price": "1",
            "size": "1",
            "trade_time": "2026-12-01T10:00:00Z",
        },
    )

    unknown, _ = await _record(
        app, _payload("r-1", "BUY", "1", "1", trade_type="REVERSAL", original_trade_id="spot-1")
    )
    other_product, other_body = await _record(
        app,
        _payload(
            "r-2",
            "BUY",
            "1",
            "1",
            product_id="ETH-USD",
            trade_type="REVERSAL",
            original_trade_id="f-1",
        ),
    )

    assert unknown == 404
    assert other_product == 422
    assert "same product" in other_body["error"]


async def test_list_futures_fills_filters_by_product_newest_first_with_paging() -> None:
    app = build_test_app()
    await _record(app, _payload("b-1", "BUY", "1", "100", minute=1))
    await _record(app, _payload("b-2", "SELL", "1", "110", minute=3))
    await _record(app, _payload("e-1", "BUY", "1", "5", minute=2, product_id="ETH-USD"))

    _, btc = await send_request(
        app, "GET", f"{API}/futures-fills?product_id=BTC-USD&limit=1&page=2"
    )
    _, everything = await send_request(app, "GET", f"{API}/futures-fills")
    bad_status, _ = await send_request(app, "GET", f"{API}/futures-fills?limit=0")

    assert [item["trade_id"] for item in btc["data"]] == ["b-1"]
    assert btc["meta"] == {"total": 2, "page": 2, "limit": 1}
    assert [item["trade_id"] for item in everything["data"]] == ["b-2", "e-1", "b-1"]
    assert bad_status == 422


async def test_get_futures_fill_by_trade_id() -> None:
    app = build_test_app()
    await _record(app, _payload("f-1", "BUY", "1", "100"))

    found, body = await send_request(app, "GET", f"{API}/futures-fills/f-1")
    missing, _ = await send_request(app, "GET", f"{API}/futures-fills/f-2")

    assert found == 200
    assert body["data"]["leverage"] == 10
    assert missing == 404


async def test_position_after_add_and_partial_reduce() -> None:
    app = build_test_app()
    await _record(app, _payload("b-1", "BUY", "1", "100", minute=0, commission="0.1"))
    await _record(app, _payload("b-2", "BUY", "1", "110", minute=1, commission="0.1"))
    await _record(app, _payload("s-1", "SELL", "1.5", "120", minute=2, leverage=20))

    status_code, body = await _position(app, "btc-usd")

    assert status_code == 200
    # entry 105; realized 1.5 x 15 = 22.5 minus 0.2 fees
    assert body["data"] == {
        "product_id": "BTC-USD",
        "side": "LONG",
        "size": "0.5",
        "entry_price": "105",
        "leverage": 20,
        "realized_pnl": "22.3",
        "fees_paid": "0.2",
        "fill_count": 3,
    }


async def test_short_flip_through_the_api() -> None:
    app = build_test_app()
    await _record(app, _payload("b-1", "BUY", "1", "100", minute=0))
    await _record(app, _payload("s-1", "SELL", "3", "90", minute=1))

    _, body = await _position(app)

    data = body["data"]
    assert (data["side"], data["size"], data["entry_price"]) == ("SHORT", "2", "90")
    assert data["realized_pnl"] == "-10"


async def test_position_without_fills_is_flat() -> None:
    app = build_test_app()

    status_code, body = await _position(app, "SOL-USD")

    assert status_code == 200
    data = body["data"]
    assert (data["side"], data["size"], data["fill_count"]) == ("FLAT", "0", 0)
    assert data["entry_price"] is None
    assert data["leverage"] is None


async def test_position_rejects_a_malformed_product() -> None:
    app = build_test_app()

    status_code, _ = await _position(app, "BTCUSD")

    assert status_code == 422


async def test_reversal_removes_the_fill_from_the_position() -> None:
    app = build_test_app()
    await _record(app, _payload("b-1", "BUY", "1", "100", minute=0))
    await _record(app, _payload("b-2", "BUY", "1", "200", minute=1))
    await _record(
        app,
        _payload(
            "r-1", "BUY", "1", "100", minute=5, trade_type="REVERSAL", original_trade_id="b-1"
        ),
    )

    _, body = await _position(app)

    assert (body["data"]["size"], body["data"]["entry_price"]) == ("1", "200")


async def test_spot_and_futures_journals_are_separate() -> None:
    app = build_test_app()
    await _record(app, _payload("f-1", "SELL", "1", "100"))

    _, spot = await send_request(app, "GET", f"{API}/pnl/BTC-USD")
    _, futures = await _position(app)

    assert spot["data"]["fill_count"] == 0
    assert futures["data"]["side"] == "SHORT"


async def test_database_errors_return_generic_503() -> None:
    app = build_test_app(futures_fill_repository=_BrokenFuturesFillRepository())

    record_status, record_body = await _record(app, _payload("f-1", "BUY", "1", "1"))
    position_status, position_body = await _position(app)
    list_status, _ = await send_request(app, "GET", f"{API}/futures-fills")

    assert (record_status, position_status, list_status) == (503, 503, 503)
    assert "secret" not in record_body["error"]
    assert "secret" not in position_body["error"]


async def test_openapi_docs_say_nothing_is_sent_to_an_exchange() -> None:
    app = build_test_app()

    _, schema = await send_request(app, "GET", "/openapi.json")

    record_doc = schema["paths"][f"{API}/futures-fills"]["post"]["description"]
    position_doc = schema["paths"][f"{API}/futures-position/{{product_id}}"]["get"]["description"]
    assert "nothing is sent to an exchange" in record_doc
    assert "Not investment advice" in position_doc


async def _patch(app: FastAPI, trade_id: str, body: dict[str, Any]) -> tuple[int, Any]:
    return await send_request(app, "PATCH", f"{API}/futures-fills/{trade_id}", body)


async def test_record_with_take_profit_and_stop_loss() -> None:
    app = build_test_app()

    status_code, body = await _record(
        app, _payload("f-1", "BUY", "1", "100", take_profit="120.5", stop_loss="95")
    )

    assert status_code == 201
    data = body["data"]
    assert (data["take_profit"], data["stop_loss"], data["show_on_chart"]) == (
        "120.5",
        "95",
        True,
    )


async def test_record_without_exit_levels_returns_nulls() -> None:
    app = build_test_app()

    _, body = await _record(app, _payload("f-1", "SELL", "1", "100"))

    assert (body["data"]["take_profit"], body["data"]["stop_loss"]) == (None, None)


async def test_record_rejects_one_sided_or_misplaced_exit_levels() -> None:
    app = build_test_app()

    one_sided, one_body = await _record(app, _payload("f-1", "BUY", "1", "100", take_profit="110"))
    wrong_side, wrong_body = await _record(
        app, _payload("f-2", "SELL", "1", "100", take_profit="110", stop_loss="90")
    )

    assert (one_sided, wrong_side) == (422, 422)
    assert "both" in one_body["error"]
    assert "take_profit: must be below the price for a SELL" in wrong_body["error"]


async def test_replay_ignores_exit_levels_and_keeps_the_stored_ones() -> None:
    app = build_test_app()
    payload = _payload("f-1", "BUY", "1", "100", take_profit="110", stop_loss="90")
    await _record(app, payload)

    status_code, body = await _record(app, {**payload, "take_profit": "130"})

    assert status_code == 200
    assert body["data"]["take_profit"] == "110"


async def test_patch_edits_clears_and_hides_exit_levels() -> None:
    app = build_test_app()
    await _record(app, _payload("f-1", "BUY", "1", "100", take_profit="110", stop_loss="90"))

    edited, edited_body = await _patch(app, "f-1", {"take_profit": "125", "stop_loss": "95"})
    hidden, hidden_body = await _patch(app, "f-1", {"show_on_chart": False})
    cleared, cleared_body = await _patch(app, "f-1", {"clear_exit_levels": True})
    _, fetched = await send_request(app, "GET", f"{API}/futures-fills/f-1")

    assert (edited, hidden, cleared) == (200, 200, 200)
    assert (edited_body["data"]["take_profit"], edited_body["data"]["stop_loss"]) == ("125", "95")
    assert hidden_body["data"]["show_on_chart"] is False
    assert hidden_body["data"]["take_profit"] == "125"
    assert cleared_body["data"]["take_profit"] is None
    assert fetched["data"]["show_on_chart"] is False


async def test_patch_checks_levels_against_the_stored_fill() -> None:
    app = build_test_app()
    await _record(app, _payload("f-1", "BUY", "1", "100"))

    status_code, body = await _patch(app, "f-1", {"take_profit": "90", "stop_loss": "80"})

    assert status_code == 422
    assert "take_profit: must be above the price for a BUY" in body["error"]


async def test_patch_rejects_bad_payloads() -> None:
    app = build_test_app()
    await _record(app, _payload("f-1", "BUY", "1", "100"))

    one_sided, _ = await _patch(app, "f-1", {"stop_loss": "90"})
    conflicting, conflict_body = await _patch(
        app, "f-1", {"clear_exit_levels": True, "take_profit": "110", "stop_loss": "90"}
    )
    unknown_field, _ = await _patch(app, "f-1", {"price": "1"})
    not_bool, _ = await _patch(app, "f-1", {"show_on_chart": "no"})

    assert (one_sided, conflicting, unknown_field, not_bool) == (422, 422, 422, 422)
    assert "clear_exit_levels" in conflict_body["error"]


async def test_patch_missing_fill_is_404_and_adjustment_is_422() -> None:
    app = build_test_app()
    await _record(app, _payload("f-1", "BUY", "1", "100"))
    await _record(
        app,
        _payload("r-1", "BUY", "1", "100", trade_type="REVERSAL", original_trade_id="f-1"),
    )

    missing, _ = await _patch(app, "nope", {"show_on_chart": False})
    adjustment, body = await _patch(app, "r-1", {"show_on_chart": False})

    assert missing == 404
    assert adjustment == 422
    assert "FILL" in body["error"]


async def test_empty_patch_returns_the_fill_unchanged() -> None:
    app = build_test_app()
    await _record(app, _payload("f-1", "BUY", "1", "100"))

    status_code, body = await _patch(app, "f-1", {})

    assert status_code == 200
    assert body["data"]["trade_id"] == "f-1"
