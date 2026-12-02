"""Coinbase Exchange wire formats and their mapping to domain types."""

import math
from collections.abc import Sequence
from datetime import UTC, datetime
from decimal import Decimal, InvalidOperation

from domain.entities.market import Candle, Market, MarketStats
from domain.errors import ValidationError
from domain.value_objects.product_id import ProductId

ONLINE = "online"
MIN_DECIMAL_EXPONENT = -18
MAX_DECIMAL_EXPONENT = 18
_CANDLE_FIELD_COUNT = 6


def to_markets(products: Sequence[object], currencies: Sequence[object]) -> list[Market]:
    """Build online, tradable markets with currency names, skipping malformed rows."""
    currency_names = _parse_currency_names(currencies)
    markets: list[Market] = []

    for row in products:
        market = _parse_market_row(row, currency_names)

        if market is not None:
            markets.append(market)
    return markets


def to_candles(payload: object) -> list[Candle]:
    """Reorder Coinbase `[time, low, high, open, close, volume]` rows oldest first, deduped."""

    if not isinstance(payload, list):
        raise ValueError("candles payload must be a JSON array")

    parsed: list[Candle] = []

    for row in payload:
        candle = _parse_candle_row(row)

        if candle is not None:
            parsed.append(candle)

    parsed.sort(key=lambda item: item.time)
    deduped: list[Candle] = []

    for candle in parsed:
        if not deduped or deduped[-1].time != candle.time:
            deduped.append(candle)
    return deduped


def to_stats(payload: object) -> MarketStats:
    """Parse Coinbase 24h stats object into `MarketStats`."""

    if not isinstance(payload, dict):
        raise ValueError("stats payload must be a JSON object")

    return MarketStats(
        open=to_decimal(payload.get("open"), "open"),
        high=to_decimal(payload.get("high"), "high"),
        low=to_decimal(payload.get("low"), "low"),
        last=to_decimal(payload.get("last"), "last"),
        volume=to_decimal(payload.get("volume"), "volume"),
    )


def to_decimal(value: object, field: str) -> Decimal:
    """Convert a JSON/wire scalar into a finite, bounded `Decimal`."""

    if isinstance(value, bool):
        raise ValueError(f"{field}: boolean is not a decimal")

    try:
        if isinstance(value, Decimal):
            dec = value
        elif isinstance(value, int):
            dec = Decimal(value)
        elif isinstance(value, float):
            if not math.isfinite(value):
                raise ValueError(f"{field}: non-finite float")
            dec = Decimal(str(value))
        elif isinstance(value, str):
            dec = Decimal(value.strip())
        else:
            raise ValueError(f"{field}: expected decimal value")
    except InvalidOperation as exc:
        raise ValueError(f"{field}: invalid decimal") from exc

    if not dec.is_finite():
        raise ValueError(f"{field}: non-finite decimal")

    if not dec.is_zero() and not (MIN_DECIMAL_EXPONENT <= dec.adjusted() <= MAX_DECIMAL_EXPONENT):
        raise ValueError(f"{field}: decimal magnitude out of supported range")

    return dec


def _parse_currency_names(rows: Sequence[object]) -> dict[str, str]:
    names: dict[str, str] = {}

    for row in rows:
        if not isinstance(row, dict):
            continue
        code = row.get("id")
        name = row.get("name")

        if isinstance(code, str) and isinstance(name, str):
            names[code] = name
    return names


def _parse_market_row(row: object, currency_names: dict[str, str]) -> Market | None:
    if not isinstance(row, dict):
        return None
    raw_id = row.get("id")
    status = row.get("status")
    trading_disabled = row.get("trading_disabled", False)

    if not isinstance(raw_id, str) or status != ONLINE:
        return None

    if not isinstance(trading_disabled, bool) or trading_disabled:
        return None

    try:
        price_increment = to_decimal(row.get("quote_increment"), "quote_increment")
        product_id = ProductId.parse(raw_id)
    except (ValueError, ValidationError):
        return None

    return Market(
        id=product_id,
        base_name=currency_names.get(product_id.base, product_id.base),
        quote_name=currency_names.get(product_id.quote, product_id.quote),
        price_increment=price_increment,
    )


def _parse_candle_row(row: object) -> Candle | None:
    if not isinstance(row, list) or len(row) != _CANDLE_FIELD_COUNT:
        raise ValueError(f"each candle entry must be a {_CANDLE_FIELD_COUNT}-element array")
    raw_time, raw_low, raw_high, raw_open, raw_close, raw_volume = row

    if isinstance(raw_time, bool) or not isinstance(raw_time, int):
        raise ValueError("candle timestamp must be an integer")

    open_price = to_decimal(raw_open, "open")
    high_price = to_decimal(raw_high, "high")
    low_price = to_decimal(raw_low, "low")
    close_price = to_decimal(raw_close, "close")
    volume = to_decimal(raw_volume, "volume")

    try:
        timestamp = datetime.fromtimestamp(raw_time, tz=UTC)
    except (OverflowError, OSError, ValueError):
        return None

    return Candle(
        time=timestamp,
        open=open_price,
        high=high_price,
        low=low_price,
        close=close_price,
        volume=volume,
    )
