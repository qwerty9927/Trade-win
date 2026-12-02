"""Market request/response schemas and their validation into domain inputs."""

import re
from dataclasses import dataclass
from datetime import UTC, datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, field_serializer

from api.dto.common import join_validation_errors
from domain.entities.market import Candle, Market, MarketQuery, MarketStats
from domain.errors import ValidationError
from domain.value_objects.interval import Interval
from domain.value_objects.product_id import ProductId, is_code
from shared.helpers import format_decimal, strip_to_none

MAX_SEARCH_LEN = 32
_RFC3339_RE = re.compile(
    r"^\d{4}-\d{2}-\d{2}[Tt ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:[Zz]|[+-]\d{2}:\d{2})$"
)
_MIN_CANDLE_END = datetime(1970, 1, 1, tzinfo=UTC)
_MAX_CANDLE_END = datetime(9999, 1, 1, tzinfo=UTC)


@dataclass(frozen=True, slots=True)
class CandleRequest:
    """Validated candle query: interval defaults to `1h`, `end` to None."""

    interval: Interval
    end: datetime | None


class MarketListQuery(BaseModel):
    """Query parameters for filtering the market list."""

    model_config = ConfigDict(extra="forbid")

    quote: str | None = None
    q: str | None = None

    def to_domain(self) -> MarketQuery:
        """Normalize and validate quote currency and search text."""
        raw_quote = strip_to_none(self.quote)
        quote = raw_quote.upper() if raw_quote is not None and raw_quote.isascii() else raw_quote
        raw_text = strip_to_none(self.q)
        text = raw_text.lower() if raw_text is not None else None

        quote_err = (
            "quote: must be a currency code, e.g. USD"
            if quote is not None and not is_code(quote)
            else None
        )
        text_err = (
            f"q: at most {MAX_SEARCH_LEN} characters"
            if text is not None and len(text) > MAX_SEARCH_LEN
            else None
        )

        if quote_err is not None or text_err is not None:
            raise join_validation_errors([quote_err, text_err])
        return MarketQuery(quote=quote, text=text)


class CandleQuery(BaseModel):
    """Query parameters for fetching historical candles."""

    model_config = ConfigDict(extra="forbid")

    interval: str | None = None
    end: str | None = None

    def to_request(self) -> CandleRequest:
        """Validate interval and optional RFC 3339 `end` timestamp."""
        interval_val, interval_err = _parse_interval(strip_to_none(self.interval))
        end_val, end_err = _parse_end(strip_to_none(self.end))

        if interval_err is not None or end_err is not None or interval_val is None:
            raise join_validation_errors([interval_err, end_err])
        return CandleRequest(interval=interval_val, end=end_val)


class MarketRead(BaseModel):
    """Response representation of a tradable market."""

    id: str
    base: str
    quote: str
    base_name: str
    quote_name: str
    description: str
    price_increment: Decimal

    @classmethod
    def from_domain(cls, market: Market) -> "MarketRead":
        """Map a `Market` domain entity into its API response DTO."""
        return cls(
            id=market.id.value,
            base=market.id.base,
            quote=market.id.quote,
            base_name=market.base_name,
            quote_name=market.quote_name,
            description=market.description(),
            price_increment=market.price_increment,
        )

    @field_serializer("price_increment", when_used="json")
    def serialize_decimal(self, value: Decimal) -> str:
        """Serialize decimal fields as fixed-point strings in JSON."""
        return format_decimal(value)


class CandleRead(BaseModel):
    """Response representation of a single OHLCV candle (decimals as strings)."""

    time: int
    open: Decimal
    high: Decimal
    low: Decimal
    close: Decimal
    volume: Decimal

    @classmethod
    def from_domain(cls, candle: Candle) -> "CandleRead":
        """Map a `Candle` domain entity into its API response DTO."""
        return cls(
            time=int(candle.time.timestamp()),
            open=candle.open,
            high=candle.high,
            low=candle.low,
            close=candle.close,
            volume=candle.volume,
        )

    @field_serializer("open", "high", "low", "close", "volume", when_used="json")
    def serialize_decimal(self, value: Decimal) -> str:
        """Serialize OHLCV decimal fields as fixed-point strings in JSON."""
        return format_decimal(value)


class MarketStatsRead(BaseModel):
    """Response representation of rolling 24h market statistics."""

    open: Decimal
    high: Decimal
    low: Decimal
    last: Decimal
    volume: Decimal
    change: Decimal
    change_percent: Decimal

    @classmethod
    def from_domain(cls, stats: MarketStats) -> "MarketStatsRead":
        """Map a `MarketStats` domain entity into its API response DTO."""
        return cls(
            open=stats.open,
            high=stats.high,
            low=stats.low,
            last=stats.last,
            volume=stats.volume,
            change=stats.change(),
            change_percent=stats.change_percent(),
        )

    @field_serializer(
        "open",
        "high",
        "low",
        "last",
        "volume",
        "change",
        "change_percent",
        when_used="json",
    )
    def serialize_decimal(self, value: Decimal) -> str:
        """Serialize statistics decimal fields as fixed-point strings in JSON."""
        return format_decimal(value)


def parse_product_id(raw: str) -> ProductId:
    """Parse a path `product_id` into a validated `ProductId`."""
    return ProductId.parse(raw)


def _parse_interval(raw: str | None) -> tuple[Interval | None, str | None]:
    if raw is None:
        return (Interval.default(), None)

    try:
        return (Interval.parse(raw), None)
    except ValidationError as exc:
        return (None, str(exc))


def _parse_end(raw: str | None) -> tuple[datetime | None, str | None]:
    if raw is None:
        return (None, None)

    if not _RFC3339_RE.match(raw):
        return (None, "end: must be an RFC 3339 timestamp")

    try:
        parsed = datetime.fromisoformat(raw)

        if parsed.tzinfo is None:
            return (None, "end: must be an RFC 3339 timestamp")
        utc_value = parsed.astimezone(UTC)
    except (ValueError, OverflowError):
        return (None, "end: must be an RFC 3339 timestamp")

    if utc_value < _MIN_CANDLE_END or utc_value > _MAX_CANDLE_END:
        return (None, "end: must be an RFC 3339 timestamp")
    return (utc_value, None)
