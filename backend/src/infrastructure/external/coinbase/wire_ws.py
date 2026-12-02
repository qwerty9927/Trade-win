"""Coinbase Exchange WebSocket (ws-feed) message formats and their mapping to domain types."""

import json
from collections.abc import Iterable, Mapping
from datetime import datetime

from application.ports.market_feed import TickerEvent, TradeEvent
from domain.entities.market import Ticker, Trade
from domain.errors import ValidationError
from domain.value_objects.product_id import ProductId
from infrastructure.external.coinbase.wire import to_decimal
from shared.helpers import ensure_utc

# `heartbeat` arrives every second per market, so any silence means the link is stale.
CHANNELS = ("matches", "ticker", "heartbeat")
# `last_match` replays the latest trade on every subscribe; history already contains it.
TRADE_TYPES = frozenset({"match"})
SIDES = frozenset({"buy", "sell"})


def parse_message(payload: object) -> TradeEvent | TickerEvent | None:
    """Map a decoded ws-feed message to an event; None for other types or malformed rows."""

    if not isinstance(payload, Mapping):
        return None
    kind = payload.get("type")

    try:
        if kind in TRADE_TYPES:
            return TradeEvent(_to_trade(payload))

        if kind == "ticker":
            return TickerEvent(_to_ticker(payload))
    except (ValueError, ValidationError):
        return None
    return None


def error_reason(payload: object) -> str | None:
    """Return the reason of an upstream `error` message, or None for anything else."""

    if isinstance(payload, Mapping) and payload.get("type") == "error":
        return str(payload.get("reason") or payload.get("message") or "unknown error")
    return None


def subscription_message(products: Iterable[ProductId], *, subscribe: bool = True) -> str:
    """Build a `subscribe` (or `unsubscribe`) frame for every channel we stream."""
    return json.dumps(
        {
            "type": "subscribe" if subscribe else "unsubscribe",
            "product_ids": sorted(product.value for product in products),
            "channels": list(CHANNELS),
        }
    )


def _to_trade(payload: Mapping[str, object]) -> Trade:
    trade_id = payload.get("trade_id")
    side = payload.get("side")

    if isinstance(trade_id, bool) or not isinstance(trade_id, int) or trade_id < 0:
        raise ValueError("trade_id: expected non-negative integer")

    if side not in SIDES:
        raise ValueError("side: expected buy or sell")
    return Trade(
        product_id=_to_product_id(payload),
        trade_id=trade_id,
        time=_to_time(payload),
        price=to_decimal(payload.get("price"), "price"),
        size=to_decimal(payload.get("size"), "size"),
        side=str(side),
    )


def _to_ticker(payload: Mapping[str, object]) -> Ticker:
    return Ticker(
        product_id=_to_product_id(payload),
        price=to_decimal(payload.get("price"), "price"),
        open_24h=to_decimal(payload.get("open_24h"), "open_24h"),
        high_24h=to_decimal(payload.get("high_24h"), "high_24h"),
        low_24h=to_decimal(payload.get("low_24h"), "low_24h"),
        volume_24h=to_decimal(payload.get("volume_24h"), "volume_24h"),
        time=_to_time(payload),
    )


def _to_product_id(payload: Mapping[str, object]) -> ProductId:
    raw = payload.get("product_id")

    if not isinstance(raw, str):
        raise ValueError("product_id: expected string")
    return ProductId.parse(raw)


def _to_time(payload: Mapping[str, object]) -> datetime:
    raw = payload.get("time")

    if not isinstance(raw, str):
        raise ValueError("time: expected RFC 3339 string")
    parsed = datetime.fromisoformat(raw)

    if parsed.tzinfo is None:
        raise ValueError("time: missing timezone")
    return ensure_utc(parsed)
