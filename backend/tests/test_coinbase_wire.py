"""Unit tests for Coinbase wire format parsing."""

import itertools
import json
from decimal import Decimal

import pytest

from conftest import load_fixture_text
from infrastructure.external.coinbase.wire import to_candles, to_markets, to_stats


def test_markets_keep_online_products_with_currency_names() -> None:
    products = json.loads(load_fixture_text("products.json"), parse_float=Decimal)
    currencies = json.loads(load_fixture_text("currencies.json"), parse_float=Decimal)

    markets = to_markets(products, currencies)

    ids = [market.id.value for market in markets]
    assert ids == ["ETH-USD", "ETH-EUR", "BTC-USD"]
    btc = next(market for market in markets if market.id.value == "BTC-USD")
    assert btc.description() == "Bitcoin / United States Dollar"
    assert btc.price_increment == Decimal("0.01")


def test_unknown_currency_names_fall_back_to_the_code() -> None:
    products = [{"id": "ZZZ-USD", "quote_increment": "0.1", "status": "online"}]

    markets = to_markets(products, [])

    assert markets[0].description() == "ZZZ / USD"


def test_malformed_product_rows_are_skipped_not_fatal() -> None:
    products = [
        {"id": "BAD-USD", "quote_increment": None, "status": "online"},
        {"id": "OK-USD", "quote_increment": "0.01", "status": "online"},
        "not an object",
    ]

    markets = to_markets(products, [])

    assert [market.id.value for market in markets] == ["OK-USD"]


def test_candles_are_reordered_to_ohlc_oldest_first() -> None:
    payload = json.loads(load_fixture_text("candles_btc_usd_1h.json"), parse_float=Decimal)

    candles = to_candles(payload)

    assert len(candles) == 5
    assert all(left.time < right.time for left, right in itertools.pairwise(candles))
    first = candles[0]
    assert int(first.time.timestamp()) == 1_795_824_000
    assert (first.open, first.high, first.low, first.close, first.volume) == (
        Decimal("59858.49"),
        Decimal("59957.81"),
        Decimal("59832.62"),
        Decimal("59833.81"),
        Decimal("163.86620787"),
    )


def test_duplicate_buckets_are_collapsed() -> None:
    rows = [[60, 1, 2, 1, 2, 3], [60, 1, 2, 1, 2, 3], [0, 1, 1, 1, 1, 1]]

    candles = to_candles(rows)

    assert [int(candle.time.timestamp()) for candle in candles] == [0, 60]


def test_impossible_candle_timestamps_are_dropped() -> None:
    rows = [[999_999_999_999_999, 1, 2, 1, 2, 3], [60, 1, 2, 1, 2, 3]]

    candles = to_candles(rows)

    assert [int(candle.time.timestamp()) for candle in candles] == [60]


def test_stats_parse_string_decimals() -> None:
    payload = json.loads(load_fixture_text("stats_btc_usd.json"), parse_float=Decimal)

    stats = to_stats(payload)

    assert stats.last == Decimal("59422.2")
    assert stats.volume == Decimal("3728.22078518")


def test_extreme_decimal_exponent_is_rejected() -> None:
    payload = {"open": "1e9999", "high": "1", "low": "1", "last": "1", "volume": "1"}

    with pytest.raises(ValueError, match="magnitude"):
        to_stats(payload)
