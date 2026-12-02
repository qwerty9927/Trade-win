"""Framework-agnostic general helper functions shared across backend layers."""

import logging
from datetime import UTC, datetime
from decimal import Decimal

DEFAULT_MAX_IDENTIFIER_LEN = 64


def configure_logging(level_name: str) -> None:
    """Configure root logging with a standard timestamped format."""
    level = logging.getLevelNamesMapping().get(level_name.upper(), logging.INFO)
    logging.basicConfig(
        level=level,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    )


def strip_to_none(value: str | None) -> str | None:
    """Trim whitespace and collapse blank strings to None."""

    if value is None:
        return None
    trimmed = value.strip()
    return trimmed if trimmed else None


def sanitize_identifier(raw: str, max_len: int = DEFAULT_MAX_IDENTIFIER_LEN) -> str:
    """Strip non-printable characters and bound identifier length for safe messages."""

    if max_len <= 0:
        return ""
    printable = "".join(ch for ch in raw if ch.isprintable())
    return printable[:max_len]


def format_decimal(value: Decimal) -> str:
    """Serialize Decimal as a fixed-point string without scientific notation or `-0`."""

    if value.is_zero() and value.is_signed():
        value = -value
    return format(value, "f")


def now_utc_ms() -> datetime:
    """Return current UTC time truncated to millisecond precision."""
    now = datetime.now(UTC)
    return now.replace(microsecond=(now.microsecond // 1000) * 1000)


def ensure_utc(value: datetime) -> datetime:
    """Interpret naive datetimes as UTC and convert aware datetimes to UTC."""

    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


def format_utc_seconds(timestamp: datetime) -> str:
    """Format a timestamp in UTC at second precision (`YYYY-MM-DDTHH:MM:SSZ`)."""
    return ensure_utc(timestamp).strftime("%Y-%m-%dT%H:%M:%SZ")
