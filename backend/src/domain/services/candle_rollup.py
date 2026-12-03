"""Rolls stored 1m candles up into chart intervals.

Buckets start at epoch multiples of the interval, the same alignment the provider uses,
so a rolled-up candle lines up with the one the provider would have returned.
"""

from collections.abc import Iterable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from domain.entities.market import Candle
from domain.value_objects.interval import Interval
from shared.helpers import ensure_utc


@dataclass(frozen=True, slots=True)
class CandleWindow:
    """1m candles with `start <= time <= end` make up one chart page."""

    start: datetime
    end: datetime


def bucket_start(time: datetime, interval: Interval) -> datetime:
    """Return the start of the `interval` bucket holding `time`, in UTC."""
    seconds = int(ensure_utc(time).timestamp())
    return datetime.fromtimestamp(seconds - seconds % interval.seconds, tz=UTC)


def candle_window(target: datetime, interval: Interval, count: int) -> CandleWindow:
    """Return the window of `count` buckets whose last bucket holds `target`."""
    last_bucket = bucket_start(target, interval)
    start = last_bucket - timedelta(seconds=interval.seconds * (count - 1))
    return CandleWindow(start=start, end=ensure_utc(target))


def roll_up(candles: Iterable[Candle], interval: Interval) -> list[Candle]:
    """Merge 1m candles into `interval` buckets, oldest first."""
    buckets: dict[datetime, Candle] = {}

    for candle in sorted(candles, key=lambda c: c.time):
        key = bucket_start(candle.time, interval)
        current = buckets.get(key)
        buckets[key] = (
            Candle(key, candle.open, candle.high, candle.low, candle.close, candle.volume)
            if current is None
            else _merge(current, candle)
        )
    return list(buckets.values())


def _merge(bucket: Candle, later: Candle) -> Candle:
    return Candle(
        time=bucket.time,
        open=bucket.open,
        high=max(bucket.high, later.high),
        low=min(bucket.low, later.low),
        close=later.close,
        volume=bucket.volume + later.volume,
    )
