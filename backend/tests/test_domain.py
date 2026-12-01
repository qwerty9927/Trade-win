"""Unit tests for domain entities, value objects, pagination, and layer purity."""

import os
import subprocess
import sys
from decimal import Decimal
from pathlib import Path

import pytest

from domain.constants.watchlist import MAX_NAME_LEN, MAX_SYMBOLS
from domain.entities.market import Market, MarketQuery, MarketStats
from domain.errors import ConflictError, ValidationError
from domain.value_objects.interval import Interval
from domain.value_objects.product_id import ProductId
from domain.value_objects.symbol import parse_symbols
from domain.value_objects.watchlist_name import WatchlistName
from shared.pagination import Pagination


def test_skip_is_offset_of_page() -> None:
    assert Pagination(page=1, limit=10).skip() == 0
    assert Pagination(page=3, limit=10).skip() == 20


def test_parses_every_supported_interval() -> None:
    for interval in Interval:
        assert Interval.parse(interval.value) == interval
    assert Interval.parse(" 1H ") == Interval.H1
    assert Interval.H6.seconds == 21_600


def test_rejects_unsupported_intervals() -> None:
    with pytest.raises(ValidationError) as exc_info:
        Interval.parse("4h")
    assert str(exc_info.value).startswith("interval: must be one of 1m, 5m")


def test_product_id_normalizes_and_splits() -> None:
    product_id = ProductId.parse(" btc-usd ")

    assert product_id.value == "BTC-USD"
    assert (product_id.base, product_id.quote) == ("BTC", "USD")
    assert str(product_id) == "BTC-USD"


def test_product_id_rejects_malformed_ids() -> None:
    bad_ids = [
        "",
        "BTC",
        "BTC-",
        "-USD",
        "BTC-USD-X",
        "BTC_USD",
        "BTC-U$D",
        "ABCDEFGHIJKLM-USD",
    ]
    for raw in bad_ids:
        with pytest.raises(ValidationError, match="product_id:"):
            ProductId.parse(raw)


def test_market_query_filters_by_quote_and_text() -> None:
    btc = _make_market("BTC-USD", "Bitcoin")

    assert MarketQuery().matches(btc)
    assert MarketQuery(quote="USD", text="bitc").matches(btc)
    assert MarketQuery(text="btc-u").matches(btc)
    assert not MarketQuery(quote="EUR").matches(btc)
    assert not MarketQuery(text="eth").matches(btc)


def test_rank_puts_exact_base_match_first() -> None:
    query = MarketQuery(text="btc")
    wbtc = _make_market("WBTC-BTC", "Wrapped Bitcoin")
    btc = _make_market("BTC-USD", "Bitcoin")

    assert query.rank(btc) < query.rank(wbtc)
    assert btc.description() == "Bitcoin / US Dollar"


def test_stats_change_and_percent() -> None:
    stats = MarketStats(
        open=Decimal("59873.32"),
        high=Decimal("60200"),
        low=Decimal("58895"),
        last=Decimal("59320.00"),
        volume=Decimal("8412.37"),
    )

    assert stats.change() == Decimal("-553.32")
    assert stats.change_percent() == Decimal("-0.92")
    zero_open = MarketStats(
        open=Decimal("0"),
        high=Decimal("60200"),
        low=Decimal("58895"),
        last=Decimal("59320.00"),
        volume=Decimal("8412.37"),
    )
    assert zero_open.change_percent() == Decimal("0")

    extreme_ratio = MarketStats(
        open=Decimal("1"),
        high=Decimal("1e18"),
        low=Decimal("1"),
        last=Decimal("1e18"),
        volume=Decimal("1"),
    )
    assert extreme_ratio.change_percent() == Decimal("99999999999999999900.00")


def test_watchlist_name_and_symbols_rules() -> None:
    assert WatchlistName.parse("  My List ").value == "My List"
    with pytest.raises(ValidationError, match="name:"):
        WatchlistName.parse("   ")
    with pytest.raises(ValidationError, match="name:"):
        WatchlistName.parse("x" * (MAX_NAME_LEN + 1))
    with pytest.raises(ValidationError, match="name:"):
        WatchlistName.parse("bad\nname")
    with pytest.raises(ValidationError, match="name:"):
        WatchlistName.parse("bad\x85name")

    conflict = ConflictError.watchlist_name_taken("bad\n" + ("x" * 100))
    assert "\n" not in str(conflict)
    assert len(str(conflict)) < 100

    assert parse_symbols([" btcusd ", "BITSTAMP:BTCUSD", "BTCUSD"]) == [
        "BTCUSD",
        "BITSTAMP:BTCUSD",
    ]
    with pytest.raises(ValidationError, match="symbols:"):
        parse_symbols([f"S{i}" for i in range(MAX_SYMBOLS + 1)])


def test_domain_and_application_do_not_load_frameworks() -> None:
    src_dir = Path(__file__).resolve().parents[1] / "src"
    env = {**os.environ, "PYTHONPATH": str(src_dir)}
    probe = (
        "import importlib, pkgutil, sys;"
        "import domain, application;"
        "[importlib.import_module(m.name) for pkg in (domain, application) "
        "for m in pkgutil.walk_packages(pkg.__path__, pkg.__name__ + '.')];"
        "bad = [m for m in ('fastapi', 'pydantic', 'pymongo', 'httpx', 'apscheduler') "
        "if m in sys.modules];"
        "assert not bad, bad"
    )
    result = subprocess.run([sys.executable, "-c", probe], capture_output=True, text=True, env=env)
    assert result.returncode == 0, result.stderr


def _make_market(product_id: str, base_name: str) -> Market:
    return Market(
        id=ProductId.parse(product_id),
        base_name=base_name,
        quote_name="US Dollar",
        price_increment=Decimal("0.01"),
    )
