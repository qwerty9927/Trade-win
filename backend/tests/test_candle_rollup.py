"""Unit tests for rolling stored 1m candles up into chart intervals."""

from datetime import UTC, datetime, timedelta
from decimal import Decimal

from domain.entities.market import Candle
from domain.services.candle_rollup import bucket_start, candle_window, roll_up
from domain.value_objects.interval import Interval

T0 = datetime(2026, 12, 1, 0, 0, tzinfo=UTC)
MINUTE = timedelta(minutes=1)


def _m1(offset_minutes: int, o: str, h: str, low: str, c: str, v: str) -> Candle:
    return Candle(
        time=T0 + MINUTE * offset_minutes,
        open=Decimal(o),
        high=Decimal(h),
        low=Decimal(low),
        close=Decimal(c),
        volume=Decimal(v),
    )


def test_bucket_start_aligns_to_epoch_multiples_of_the_interval() -> None:
    at = datetime(2026, 12, 1, 7, 44, 59, tzinfo=UTC)

    assert bucket_start(at, Interval.M1) == datetime(2026, 12, 1, 7, 44, tzinfo=UTC)
    assert bucket_start(at, Interval.M15) == datetime(2026, 12, 1, 7, 30, tzinfo=UTC)
    assert bucket_start(at, Interval.H6) == datetime(2026, 12, 1, 6, 0, tzinfo=UTC)
    assert bucket_start(at, Interval.D1) == datetime(2026, 12, 1, 0, 0, tzinfo=UTC)


def test_candle_window_spans_count_buckets_ending_at_the_target_bucket() -> None:
    target = datetime(2026, 12, 1, 7, 44, 30, tzinfo=UTC)

    window = candle_window(target, Interval.M5, 300)

    assert window.end == target
    assert window.start == datetime(2026, 12, 1, 7, 40, tzinfo=UTC) - timedelta(minutes=5 * 299)


def test_roll_up_merges_minutes_into_ohlcv_buckets_oldest_first() -> None:
    candles = [
        _m1(6, "13", "14", "12", "13.5", "1"),
        _m1(0, "10", "11", "9", "10.5", "1"),
        _m1(1, "10.5", "12", "10", "11", "2.5"),
        _m1(4, "11", "11.5", "8", "9", "0.5"),
    ]

    result = roll_up(candles, Interval.M5)

    assert result == [
        Candle(T0, Decimal("10"), Decimal("12"), Decimal("8"), Decimal("9"), Decimal("4.0")),
        Candle(
            T0 + MINUTE * 5,
            Decimal("13"),
            Decimal("14"),
            Decimal("12"),
            Decimal("13.5"),
            Decimal("1"),
        ),
    ]


def test_roll_up_keeps_one_minute_candles_unchanged() -> None:
    candles = [_m1(1, "2", "3", "1", "2", "1"), _m1(0, "1", "2", "1", "2", "1")]

    assert roll_up(candles, Interval.M1) == sorted(candles, key=lambda c: c.time)


def test_roll_up_of_nothing_is_empty() -> None:
    assert roll_up([], Interval.H1) == []
