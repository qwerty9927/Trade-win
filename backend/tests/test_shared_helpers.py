"""Unit tests for general helper functions in `shared.helpers`."""

from datetime import UTC, datetime, timedelta, timezone
from decimal import Decimal

from shared.helpers import (
    DEFAULT_MAX_IDENTIFIER_LEN,
    ensure_utc,
    format_decimal,
    format_utc_seconds,
    now_utc_ms,
    sanitize_identifier,
    strip_to_none,
)


def test_strip_to_none_handles_none_blank_and_padded() -> None:
    assert strip_to_none(None) is None
    assert strip_to_none("") is None
    assert strip_to_none("   \t\n ") is None
    assert strip_to_none("  ok  ") == "ok"


def test_sanitize_identifier_strips_control_chars_and_bounds_length() -> None:
    raw = "bad\nid\x00with\x85ctrl-" + ("a" * 100)
    sanitized = sanitize_identifier(raw)
    assert "\n" not in sanitized
    assert "\x00" not in sanitized
    assert "\x85" not in sanitized
    assert len(sanitized) == DEFAULT_MAX_IDENTIFIER_LEN
    assert sanitize_identifier("abcdef", max_len=3) == "abc"
    assert sanitize_identifier("abcdef", max_len=0) == ""
    assert sanitize_identifier("abcdef", max_len=-1) == ""


def test_format_decimal_formats_fixed_point_without_negative_zero() -> None:
    assert format_decimal(Decimal("0.00000001")) == "0.00000001"
    assert format_decimal(Decimal("-0")) == "0"
    assert format_decimal(Decimal("-5.00")) == "-5.00"
    assert format_decimal(Decimal("1e5")) == "100000"


def test_now_utc_ms_is_utc_at_millisecond_precision() -> None:
    stamp = now_utc_ms()
    assert stamp.tzinfo == UTC
    assert stamp.microsecond % 1000 == 0


def test_ensure_utc_normalizes_naive_and_offset_datetimes() -> None:
    naive = datetime(2026, 11, 28, 12, 30, 0)
    assert ensure_utc(naive) == datetime(2026, 11, 28, 12, 30, 0, tzinfo=UTC)

    plus_two = datetime(2026, 11, 28, 14, 30, 0, tzinfo=timezone(timedelta(hours=2)))
    assert ensure_utc(plus_two) == datetime(2026, 11, 28, 12, 30, 0, tzinfo=UTC)


def test_format_utc_seconds_renders_iso_z() -> None:
    naive = datetime(2026, 11, 28, 12, 30, 45, 999999)
    offset = datetime(2026, 11, 28, 14, 30, 45, tzinfo=timezone(timedelta(hours=2)))
    assert format_utc_seconds(naive) == "2026-11-28T12:30:45Z"
    assert format_utc_seconds(offset) == "2026-11-28T12:30:45Z"
