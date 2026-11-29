"""Tests for `CoinbaseClient` using in-process `httpx.MockTransport`."""

import asyncio
import itertools
from collections.abc import Callable, Coroutine
from datetime import UTC, datetime
from decimal import Decimal

import httpx
import pytest

from conftest import load_fixture_text
from domain.value_objects.interval import Interval
from domain.value_objects.product_id import ProductId
from infrastructure.external.coinbase.client import (
    CoinbaseClient,
    candle_query,
)
from shared.errors import UpstreamError


def test_candle_query_without_end_sends_only_granularity() -> None:
    assert candle_query(Interval.H1, None) == {"granularity": "3600"}


def test_candle_query_with_end_spans_at_most_300_buckets() -> None:
    end = datetime.fromtimestamp(1_795_910_400, tz=UTC)

    query = candle_query(Interval.M1, end)

    assert query == {
        "granularity": "60",
        "start": "2026-11-28T19:01:00Z",
        "end": "2026-11-29T00:00:00Z",
    }


async def test_lists_online_markets_with_names_and_sends_user_agent() -> None:
    async with _make_client(_markets_handler) as client:
        markets = await client.list_markets()

    assert [market.id.value for market in markets] == ["ETH-USD", "ETH-EUR", "BTC-USD"]
    assert markets[1].quote_name == "Euro"


async def test_fetches_candles_with_granularity_oldest_first() -> None:
    async with _make_client(_candles_handler) as client:
        candles = await client.get_candles(_btc_usd(), Interval.H1, None)

    assert len(candles) == 5
    assert all(left.time < right.time for left, right in itertools.pairwise(candles))


async def test_fetches_stats() -> None:
    async with _make_client(_stats_handler) as client:
        stats = await client.get_stats(_btc_usd())

    assert stats.last == Decimal("59422.2")


async def test_error_status_maps_to_upstream() -> None:
    async with _make_client(_rate_limited_status_handler) as client:
        with pytest.raises(UpstreamError):
            await client.get_stats(_btc_usd())


async def test_malformed_body_and_non_finite_json_map_to_upstream() -> None:
    async with _make_client(_malformed_candles_handler) as client:
        with pytest.raises(UpstreamError):
            await client.get_candles(_btc_usd(), Interval.M1, None)

    async with _make_client(_nan_stats_handler) as nan_client:
        with pytest.raises(UpstreamError):
            await nan_client.get_stats(_btc_usd())


async def test_slow_response_times_out_as_upstream() -> None:
    async with _make_client(_slow_handler, timeout_secs=0.05) as client:
        with pytest.raises(UpstreamError):
            await client.get_stats(_btc_usd())


async def test_rate_limit_timeout_maps_to_upstream() -> None:
    async with _make_client(_stats_handler, rate_limit_wait_secs=0.05) as client:
        # Burst (10) + 0.05s queue (~1 slot) overflows cleanly in milliseconds.
        tasks = [client.get_stats(_btc_usd()) for _ in range(15)]
        results = await asyncio.gather(*tasks, return_exceptions=True)

    assert any(isinstance(item, UpstreamError) for item in results)


def _btc_usd() -> ProductId:
    return ProductId.parse("BTC-USD")


def _make_client(
    handler: (
        Callable[[httpx.Request], httpx.Response]
        | Callable[[httpx.Request], Coroutine[None, None, httpx.Response]]
    ),
    *,
    timeout_secs: float = 2.0,
    rate_limit_wait_secs: float = 3.0,
) -> CoinbaseClient:
    return CoinbaseClient(
        "https://coinbase.example",
        timeout_secs,
        rate_limit_wait_secs=rate_limit_wait_secs,
        transport=httpx.MockTransport(handler),
    )


def _markets_handler(request: httpx.Request) -> httpx.Response:
    if request.url.path == "/products":
        assert request.headers["user-agent"].startswith("tradewin-backend/")
        return httpx.Response(200, text=load_fixture_text("products.json"))
    if request.url.path == "/currencies":
        return httpx.Response(200, text=load_fixture_text("currencies.json"))
    return httpx.Response(404)


def _candles_handler(request: httpx.Request) -> httpx.Response:
    assert request.url.path == "/products/BTC-USD/candles"
    assert request.url.params["granularity"] == "3600"
    return httpx.Response(200, text=load_fixture_text("candles_btc_usd_1h.json"))


def _stats_handler(request: httpx.Request) -> httpx.Response:
    assert request.url.path == "/products/BTC-USD/stats"
    return httpx.Response(200, text=load_fixture_text("stats_btc_usd.json"))


def _rate_limited_status_handler(_request: httpx.Request) -> httpx.Response:
    return httpx.Response(429)


def _malformed_candles_handler(_request: httpx.Request) -> httpx.Response:
    return httpx.Response(200, text='{"message":"oops"}')


def _nan_stats_handler(_request: httpx.Request) -> httpx.Response:
    return httpx.Response(
        200,
        text='{"open":NaN,"high":"1","low":"1","last":"1","volume":"1"}',
    )


async def _slow_handler(_request: httpx.Request) -> httpx.Response:
    await asyncio.sleep(0.2)
    return httpx.Response(200, text="{}")
