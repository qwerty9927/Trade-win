"""Trade journal HTTP API tests (fills and P&L) backed by the in-memory fill fake."""

from typing import Any

from fastapi import FastAPI

from conftest import API, build_test_app, send_request
from domain.entities.fill import Fill, NewFill
from domain.value_objects.product_id import ProductId
from domain.value_objects.trade import TradeId
from shared.errors import DatabaseError


class _BrokenFillRepository:
    async def get(self, trade_id: TradeId) -> Fill | None:
        raise DatabaseError("secret mongo connection string")

    async def insert(self, new: NewFill) -> Fill | None:
        raise DatabaseError("secret")

    async def list_page(
        self, product_id: ProductId | None, skip: int, limit: int
    ) -> tuple[list[Fill], int]:
        raise DatabaseError("secret")

    async def list_for_product(self, product_id: ProductId, limit: int) -> list[Fill]:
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
        "trade_time": f"2026-11-01T10:{minute:02d}:00.123456Z",
        **extra,
    }


async def _record(app: FastAPI, payload: dict[str, Any]) -> tuple[int, Any]:
    return await send_request(app, "POST", f"{API}/fills", payload)


async def test_record_fill_returns_201_with_decimal_strings() -> None:
    app = build_test_app()

    status_code, body = await _record(
        app, _payload("t-1", "buy", "0.5", "60000.10", commission="1")
    )

    assert status_code == 201
    data = body["data"]
    assert data["trade_id"] == "t-1"
    assert data["product_id"] == "BTC-USD"
    assert data["side"] == "BUY"
    assert (data["price"], data["size"], data["commission"]) == ("60000.10", "0.5", "1")
    assert data["trade_type"] == "FILL"
    assert data["original_trade_id"] is None
    assert data["trade_time"].startswith("2026-11-01T10:00:00.123")


async def test_replaying_the_same_fill_is_idempotent() -> None:
    app = build_test_app()
    payload = _payload("t-1", "BUY", "1", "100")

    first, _ = await _record(app, payload)
    replay, body = await _record(app, {**payload, "price": "100.00"})
    _, listing = await send_request(app, "GET", f"{API}/fills")

    assert (first, replay) == (201, 200)
    assert body["data"]["price"] == "100"
    assert listing["meta"]["total"] == 1


async def test_taken_trade_id_with_different_data_is_409() -> None:
    app = build_test_app()
    await _record(app, _payload("t-1", "BUY", "1", "100"))

    status_code, body = await _record(app, _payload("t-1", "BUY", "2", "100"))

    assert status_code == 409
    assert body["success"] is False
    assert "t-1" in body["error"]


async def test_invalid_fill_reports_every_field() -> None:
    app = build_test_app()

    status_code, body = await _record(
        app,
        _payload(
            " ",
            "hold",
            "0",
            "-1",
            commission="-0.1",
            product_id="BTCUSD",
            trade_type="SYNTHETIC",
        ),
    )

    assert status_code == 422
    for field in ("trade_id:", "product_id:", "side:", "price:", "size:", "commission:"):
        assert field in body["error"]
    assert "trade_type:" in body["error"]


async def test_original_trade_id_rules_for_fill_and_adjustments() -> None:
    app = build_test_app()

    plain, plain_body = await _record(app, _payload("t-1", "BUY", "1", "1", original_trade_id="x"))
    missing, missing_body = await _record(
        app, _payload("r-1", "BUY", "1", "1", trade_type="REVERSAL")
    )
    self_ref, self_body = await _record(
        app, _payload("r-1", "BUY", "1", "1", trade_type="REVERSAL", original_trade_id="r-1")
    )

    assert (plain, missing, self_ref) == (422, 422, 422)
    assert "only allowed" in plain_body["error"]
    assert "required" in missing_body["error"]
    assert "must differ" in self_body["error"]


async def test_adjustment_must_name_an_existing_fill_of_the_same_product() -> None:
    app = build_test_app()
    await _record(app, _payload("t-1", "BUY", "1", "100"))
    await _record(
        app,
        _payload("c-1", "BUY", "1", "90", trade_type="CORRECTION", original_trade_id="t-1"),
    )

    unknown, _ = await _record(
        app, _payload("r-1", "BUY", "1", "1", trade_type="REVERSAL", original_trade_id="nope")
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
            original_trade_id="t-1",
        ),
    )
    of_adjustment, adjustment_body = await _record(
        app, _payload("r-3", "BUY", "1", "1", trade_type="REVERSAL", original_trade_id="c-1")
    )

    assert unknown == 404
    assert other_product == 422
    assert "same product" in other_body["error"]
    assert of_adjustment == 422
    assert "must name a FILL" in adjustment_body["error"]


async def test_list_fills_filters_by_product_newest_first_with_paging() -> None:
    app = build_test_app()
    await _record(app, _payload("b-1", "BUY", "1", "100", minute=1))
    await _record(app, _payload("b-2", "BUY", "1", "110", minute=3))
    await _record(app, _payload("e-1", "BUY", "1", "5", minute=2, product_id="ETH-USD"))

    _, btc = await send_request(app, "GET", f"{API}/fills?product_id=BTC-USD&limit=1&page=2")
    _, everything = await send_request(app, "GET", f"{API}/fills")
    bad_status, _ = await send_request(app, "GET", f"{API}/fills?limit=0&product_id=x")

    assert [item["trade_id"] for item in btc["data"]] == ["b-1"]
    assert btc["meta"] == {"total": 2, "page": 2, "limit": 1}
    assert [item["trade_id"] for item in everything["data"]] == ["b-2", "e-1", "b-1"]
    assert bad_status == 422


async def test_get_fill_by_trade_id() -> None:
    app = build_test_app()
    await _record(app, _payload("t-1", "BUY", "1", "100"))

    found, body = await send_request(app, "GET", f"{API}/fills/t-1")
    missing, _ = await send_request(app, "GET", f"{API}/fills/t-2")

    assert found == 200
    assert body["data"]["trade_id"] == "t-1"
    assert missing == 404


async def _record_partial_sell(app: FastAPI) -> None:
    await _record(app, _payload("b-1", "BUY", "1", "100", minute=0, commission="1"))
    await _record(app, _payload("b-2", "BUY", "1", "200", minute=1, commission="1"))
    await _record(app, _payload("s-1", "SELL", "1.5", "300", minute=2, commission="2"))


async def test_pnl_fifo_with_fees_in_basis_and_market_price() -> None:
    app = build_test_app()
    await _record_partial_sell(app)

    status_code, body = await send_request(
        app, "GET", f"{API}/pnl/btc-usd?method=fifo&market_price=250"
    )

    assert status_code == 200
    data = body["data"]
    # basis sold = 101 + 0.5 x 201 = 201.5; proceeds 450 - 2 = 448
    assert data == {
        "product_id": "BTC-USD",
        "method": "fifo",
        "fee_mode": "in_basis",
        "position_size": "0.5",
        "cost_basis": "100.5",
        "average_cost": "201",
        "realized_pnl": "246.5",
        "fees_paid": "4",
        "market_price": "250",
        "market_value": "125",
        "unrealized_pnl": "24.5",
        "fill_count": 3,
        "open_lots": [
            {
                "trade_id": "b-2",
                "trade_time": "2026-11-01T10:01:00.123000Z",
                "size": "0.5",
                "cost": "100.5",
            }
        ],
    }


async def test_pnl_average_with_realized_fees_has_same_total() -> None:
    app = build_test_app()
    await _record_partial_sell(app)

    _, body = await send_request(
        app, "GET", f"{API}/pnl/BTC-USD?method=AVERAGE&fee_mode=realized&market_price=250"
    )

    data = body["data"]
    # avg 150 -> basis 225; realized = 450 - 225 - 4 fees = 221; remaining 75
    assert (data["realized_pnl"], data["cost_basis"], data["unrealized_pnl"]) == (
        "221",
        "75",
        "50",
    )
    assert data["open_lots"] == []


async def test_pnl_without_fills_or_market_price() -> None:
    app = build_test_app()

    status_code, body = await send_request(app, "GET", f"{API}/pnl/SOL-USD")

    assert status_code == 200
    data = body["data"]
    assert (data["position_size"], data["realized_pnl"], data["fill_count"]) == ("0", "0", 0)
    assert data["average_cost"] is None
    assert data["unrealized_pnl"] is None


async def test_pnl_rejects_bad_query_and_product() -> None:
    app = build_test_app()

    bad_query, body = await send_request(
        app, "GET", f"{API}/pnl/BTC-USD?method=lifo&fee_mode=x&market_price=0"
    )
    bad_product, _ = await send_request(app, "GET", f"{API}/pnl/BTCUSD")

    assert bad_query == 422
    for field in ("method:", "fee_mode:", "market_price:"):
        assert field in body["error"]
    assert bad_product == 422


async def test_pnl_oversold_position_is_409() -> None:
    app = build_test_app()
    await _record(app, _payload("b-1", "BUY", "1", "100", minute=0))
    await _record(app, _payload("s-1", "SELL", "2", "100", minute=1))

    status_code, body = await send_request(app, "GET", f"{API}/pnl/BTC-USD")

    assert status_code == 409
    assert "s-1" in body["error"]


async def test_reversal_through_the_api_removes_the_fill_from_pnl() -> None:
    app = build_test_app()
    await _record(app, _payload("b-1", "BUY", "1", "100", minute=0))
    await _record(app, _payload("b-2", "BUY", "1", "200", minute=1))
    await _record(
        app,
        _payload(
            "r-1", "BUY", "1", "100", minute=5, trade_type="REVERSAL", original_trade_id="b-1"
        ),
    )

    _, body = await send_request(app, "GET", f"{API}/pnl/BTC-USD")

    assert (body["data"]["position_size"], body["data"]["cost_basis"]) == ("1", "200")


async def test_database_errors_return_generic_503() -> None:
    app = build_test_app(fill_repository=_BrokenFillRepository())

    record_status, record_body = await _record(app, _payload("t-1", "BUY", "1", "1"))
    pnl_status, pnl_body = await send_request(app, "GET", f"{API}/pnl/BTC-USD")
    list_status, _ = await send_request(app, "GET", f"{API}/fills")

    assert (record_status, pnl_status, list_status) == (503, 503, 503)
    assert "secret" not in record_body["error"]
    assert "secret" not in pnl_body["error"]


async def test_openapi_docs_say_not_tax_advice() -> None:
    app = build_test_app()

    _, schema = await send_request(app, "GET", "/openapi.json")

    pnl_doc = schema["paths"][f"{API}/pnl/{{product_id}}"]["get"]["description"]
    fill_doc = schema["paths"][f"{API}/fills"]["post"]["description"]
    assert "Not tax advice" in pnl_doc
    assert "Not tax advice" in fill_doc
