"""Unit tests for watchlist and market DTOs."""

from decimal import Decimal

import pytest

from api.dto.market import (
    MAX_SEARCH_LEN,
    CandleQuery,
    CandleRequest,
    MarketListQuery,
)
from api.dto.watchlist import PageQuery, WatchlistCreate, WatchlistUpdate
from domain.entities.market import MarketQuery
from domain.entities.watchlist import WatchlistChanges
from domain.errors import ValidationError
from domain.value_objects.interval import Interval
from domain.value_objects.symbol import MAX_SYMBOLS
from domain.value_objects.watchlist_name import MAX_NAME_LEN
from shared.helpers import format_decimal
from shared.pagination import (
    DEFAULT_PAGE_SIZE,
    MAX_PAGE,
    MAX_PAGE_SIZE,
    Pagination,
)


def test_create_normalizes_name_and_symbols() -> None:
    new = WatchlistCreate(
        name="  Crypto ",
        symbols=[" btcusd ", "BITSTAMP:BTCUSD", "BTCUSD"],
    ).to_domain()

    assert new.name == "Crypto"
    assert new.symbols == ["BTCUSD", "BITSTAMP:BTCUSD"]


def test_create_reports_every_invalid_field() -> None:
    with pytest.raises(ValidationError) as exc_info:
        WatchlistCreate(name=" ", symbols=["ok", "bad symbol!"]).to_domain()

    message = str(exc_info.value)
    assert "name:" in message
    assert "symbols.1:" in message


def test_create_rejects_too_many_symbols_and_long_names() -> None:
    too_many = WatchlistCreate(name="x", symbols=[f"S{i}" for i in range(MAX_SYMBOLS + 1)])
    long_name = WatchlistCreate(name="n" * (MAX_NAME_LEN + 1), symbols=[])

    with pytest.raises(ValidationError):
        too_many.to_domain()
    with pytest.raises(ValidationError):
        long_name.to_domain()


def test_update_only_validates_present_fields() -> None:
    changes = WatchlistUpdate(name=None, symbols=["eth"]).to_domain()

    assert changes == WatchlistChanges(name=None, symbols=["ETH"])
    assert WatchlistUpdate().to_domain().is_empty()
    with pytest.raises(ValidationError):
        WatchlistUpdate(name="", symbols=None).to_domain()


def test_pagination_defaults() -> None:
    pagination = PageQuery().to_domain()

    assert pagination == Pagination(page=1, limit=DEFAULT_PAGE_SIZE)


def test_pagination_rejects_out_of_range() -> None:
    with pytest.raises(ValidationError):
        PageQuery(page=0, limit=None).to_domain()
    with pytest.raises(ValidationError):
        PageQuery(page=MAX_PAGE + 1, limit=None).to_domain()
    with pytest.raises(ValidationError):
        PageQuery(page=None, limit=0).to_domain()
    with pytest.raises(ValidationError):
        PageQuery(page=None, limit=MAX_PAGE_SIZE + 1).to_domain()


def test_list_query_normalizes_and_drops_blanks() -> None:
    query = MarketListQuery(quote=" usd ", q="  ").to_domain()

    assert query == MarketQuery(quote="USD", text=None)


def test_list_query_reports_every_invalid_field() -> None:
    long_text = "x" * (MAX_SEARCH_LEN + 1)
    with pytest.raises(ValidationError) as exc_info:
        MarketListQuery(quote="US D", q=long_text).to_domain()

    message = str(exc_info.value)
    assert "quote:" in message
    assert "q:" in message


def test_candle_query_defaults_and_parses() -> None:
    defaults = CandleQuery().to_request()
    explicit = CandleQuery(
        interval="15m",
        end="2026-11-29T00:00:00+07:00",
    ).to_request()

    assert defaults == CandleRequest(interval=Interval.default(), end=None)
    assert explicit.interval == Interval.M15
    assert explicit.end is not None
    assert explicit.end.isoformat() == "2026-11-28T17:00:00+00:00"


def test_candle_query_rejects_bad_interval_and_end() -> None:
    with pytest.raises(ValidationError) as exc_info:
        CandleQuery(interval="4h", end="yesterday").to_request()

    message = str(exc_info.value)
    assert "interval:" in message
    assert "end:" in message

    for boundary in ("0001-01-01T00:00:00+02:00", "9999-12-31T23:59:59-10:00"):
        with pytest.raises(ValidationError, match="end:"):
            CandleQuery(end=boundary).to_request()


def test_format_decimal_avoids_scientific_notation_and_negative_zero() -> None:
    assert format_decimal(Decimal("0.00000001")) == "0.00000001"
    assert format_decimal(Decimal("-0")) == "0"
    assert format_decimal(Decimal("-5.00")) == "-5.00"
    assert format_decimal(Decimal("100")) == "100"
