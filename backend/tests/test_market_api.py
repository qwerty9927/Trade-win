"""Market HTTP API tests backed by `FakeMarketDataProvider`."""

import asyncio
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from conftest import (
    API,
    FakeMarketDataProvider,
    InMemoryCandleRepository,
    InMemoryCollectorState,
    build_test_app,
    send_request,
)
from domain.entities.market import Candle, MarketStats
from domain.value_objects.interval import Interval
from domain.value_objects.product_id import ProductId

BTC = ProductId.parse("BTC-USD")


class _SlowStatsProvider(FakeMarketDataProvider):
    async def get_stats(self, product: ProductId) -> MarketStats:
        await asyncio.sleep(0.02)
        return await super().get_stats(product)


async def test_lists_markets_sorted_with_descriptions() -> None:
    status_code, body = await send_request(build_test_app(), "GET", _url())

    assert status_code == 200
    ids = [item["id"] for item in body["data"]]
    assert ids == ["BTC-USD", "ETH-EUR", "ETH-USD", "SOL-USD"]
    assert body["data"][0] == {
        "id": "BTC-USD",
        "base": "BTC",
        "quote": "USD",
        "base_name": "Bitcoin",
        "quote_name": "US Dollar",
        "description": "Bitcoin / US Dollar",
        "price_increment": "0.01",
    }


async def test_filters_markets_by_quote_and_search_text() -> None:
    app = build_test_app()

    _, by_quote = await send_request(app, "GET", _url("?quote=eur"))
    _, by_text = await send_request(app, "GET", _url("?q=ether&quote=USD"))

    assert len(by_quote["data"]) == 1
    assert by_quote["data"][0]["id"] == "ETH-EUR"
    assert len(by_text["data"]) == 1
    assert by_text["data"][0]["id"] == "ETH-USD"


async def test_rejects_invalid_list_filters() -> None:
    app = build_test_app()

    bad_quote, body = await send_request(app, "GET", _url("?quote=U%24D"))
    unknown_param, _ = await send_request(app, "GET", _url("?page=1"))

    assert bad_quote == 422
    assert body["success"] is False
    assert unknown_param == 422


async def test_gets_one_market_case_insensitively() -> None:
    status_code, body = await send_request(build_test_app(), "GET", _url("/btc-usd"))

    assert status_code == 200
    assert body["data"]["id"] == "BTC-USD"


async def test_unknown_market_is_404_and_malformed_id_is_422() -> None:
    app = build_test_app()

    unknown, body = await send_request(app, "GET", _url("/DOGE-JPY/candles"))
    malformed, _ = await send_request(app, "GET", _url("/BTCUSD/stats"))

    assert unknown == 404
    assert body["error"] == "Market 'DOGE-JPY' not found"
    assert malformed == 422


async def test_history_page_is_served_from_stored_candles() -> None:
    candles, collector_state = InMemoryCandleRepository(), InMemoryCollectorState()
    synced = datetime.now(UTC).replace(second=0, microsecond=0)
    minutes = [_stored_minute(synced - timedelta(minutes=i)) for i in range(360)]
    await candles.upsert_many(BTC, Interval.M1, minutes)
    await collector_state.set(BTC, synced)
    end = synced - timedelta(minutes=30)
    app = build_test_app(candles=candles, collector_state=collector_state)

    status_code, body = await send_request(
        app, "GET", _url(f"/BTC-USD/candles?interval=1m&end={end:%Y-%m-%dT%H:%M:%SZ}")
    )

    assert status_code == 200
    assert len(body["data"]) == 300
    assert body["data"][-1] == {
        "time": int(end.timestamp()),
        "open": "100",
        "high": "101",
        "low": "99",
        "close": "100.5",
        "volume": "2",
    }


async def test_returns_candles_with_string_decimals_oldest_first() -> None:
    status_code, body = await send_request(
        build_test_app(),
        "GET",
        _url("/BTC-USD/candles?interval=15m"),
    )

    assert status_code == 200
    assert body["data"] == [
        {
            "time": 1_795_824_000,
            "open": "100",
            "high": "110",
            "low": "90",
            "close": "105",
            "volume": "1.5",
        },
        {
            "time": 1_795_824_900,
            "open": "100",
            "high": "110",
            "low": "90",
            "close": "95.5",
            "volume": "1.5",
        },
    ]


async def test_rejects_unsupported_interval_and_bad_end() -> None:
    status_code, body = await send_request(
        build_test_app(),
        "GET",
        _url("/BTC-USD/candles?interval=4h&end=tomorrow"),
    )

    assert status_code == 422
    error = body["error"]
    assert "interval:" in error
    assert "end:" in error

    boundary_status, _ = await send_request(
        build_test_app(),
        "GET",
        _url("/BTC-USD/candles?end=0001-01-01T00:00:00%2B02:00"),
    )
    assert boundary_status == 422


async def test_returns_stats_with_change() -> None:
    status_code, body = await send_request(build_test_app(), "GET", _url("/ETH-EUR/stats"))

    assert status_code == 200
    assert body["data"]["last"] == "190"
    assert body["data"]["change"] == "-10"
    assert body["data"]["change_percent"] == "-5.00"


async def test_provider_failure_is_enveloped_502_without_internals() -> None:
    app = build_test_app(provider=FakeMarketDataProvider(failing=True))

    status_code, body = await send_request(app, "GET", _url())

    assert status_code == 502
    assert body["success"] is False
    assert body["error"] == "Market data provider unavailable"


async def test_failed_market_list_is_not_retried_on_every_request() -> None:
    provider = FakeMarketDataProvider(failing=True)
    app = build_test_app(provider=provider)

    first, _ = await send_request(app, "GET", _url())
    second, body = await send_request(app, "GET", _url("/BTC-USD/candles"))

    assert (first, second) == (502, 502)
    assert body["error"] == "Market data provider unavailable"
    assert provider.list_calls == 1


async def test_stats_are_cached_briefly_per_market() -> None:
    provider = FakeMarketDataProvider()
    app = build_test_app(provider=provider)

    for path in ["/BTC-USD/stats", "/btc-usd/stats", "/ETH-USD/stats"]:
        status_code, _ = await send_request(app, "GET", _url(path))
        assert status_code == 200, path

    assert provider.stats_calls == 2


async def test_market_list_is_cached_between_requests() -> None:
    provider = FakeMarketDataProvider()
    app = build_test_app(provider=provider)

    for path in ["", "/BTC-USD", "/BTC-USD/candles", "/ETH-USD/stats"]:
        status_code, _ = await send_request(app, "GET", _url(path))
        assert status_code == 200, path

    assert provider.list_calls == 1


async def test_stale_market_list_is_served_when_refresh_fails() -> None:
    provider = FakeMarketDataProvider()
    app = build_test_app(provider=provider, ttl_secs=0.0)

    first_status, _ = await send_request(app, "GET", _url())
    assert first_status == 200

    provider.failing = True
    second_status, second_body = await send_request(app, "GET", _url())
    assert second_status == 200
    assert len(second_body["data"]) == 4
    assert provider.list_calls == 2


async def test_concurrent_stats_requests_coalesce_per_market() -> None:
    provider = _SlowStatsProvider()
    app = build_test_app(provider=provider)
    await send_request(app, "GET", _url())

    responses = await asyncio.gather(
        *(send_request(app, "GET", _url("/BTC-USD/stats")) for _ in range(5))
    )

    assert all(status_code == 200 for status_code, _ in responses)
    assert provider.stats_calls == 1


def test_market_openapi_schema_includes_query_parameters() -> None:
    spec = build_test_app().openapi()
    list_params = {
        param["name"] for param in spec["paths"][f"{API}/markets"]["get"].get("parameters", [])
    }
    candle_params = {
        param["name"]
        for param in spec["paths"][f"{API}/markets/{{product_id}}/candles"]["get"].get(
            "parameters", []
        )
    }
    assert {"quote", "q"}.issubset(list_params)
    assert {"interval", "end"}.issubset(candle_params)


def _stored_minute(time: datetime) -> Candle:
    return Candle(
        time=time,
        open=Decimal("100"),
        high=Decimal("101"),
        low=Decimal("99"),
        close=Decimal("100.5"),
        volume=Decimal("2"),
    )


def _url(suffix: str = "") -> str:
    return f"{API}/markets{suffix}"
