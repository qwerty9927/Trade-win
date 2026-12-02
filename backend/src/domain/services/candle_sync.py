"""Plans which 1m candle windows to fetch so a market's stored history has no holes.

Each market remembers the last minute it has stored ("synced through"). A sync refetches a
short overlap before that point, so late corrections and the still-open minute get
replaced, and walks forward to the current minute in windows of `CANDLES_PER_WINDOW`
candles, which is the most one provider request returns.
"""

from dataclasses import dataclass
from datetime import datetime, timedelta

from domain.constants.candle_sync import CANDLES_PER_WINDOW, MINUTE
from shared.helpers import ensure_utc


@dataclass(frozen=True, slots=True)
class SyncPlan:
    """Window end times to fetch, oldest first, and any range too old to refill."""

    window_ends: tuple[datetime, ...]
    skipped: tuple[datetime, datetime] | None


def plan_sync(
    synced_through: datetime | None,
    now: datetime,
    *,
    overlap: timedelta,
    lookback: timedelta,
) -> SyncPlan:
    """Return the windows covering every minute from the resume point up to `now`.

    A market with no history starts one window back. A resume point older than
    `lookback` is clamped to it, and the uncovered range is reported in `skipped`.
    """
    current = floor_minute(now)
    window = MINUTE * CANDLES_PER_WINDOW

    if synced_through is None:
        start = current - window + MINUTE
    else:
        start = min(floor_minute(synced_through) - overlap, current)

    oldest_allowed = current - lookback
    skipped = (start, oldest_allowed) if start < oldest_allowed else None
    start = max(start, oldest_allowed)

    ends: list[datetime] = []
    window_start = start

    while window_start <= current:
        ends.append(min(window_start + window - MINUTE, current))
        window_start += window
    return SyncPlan(window_ends=tuple(ends), skipped=skipped)


def floor_minute(value: datetime) -> datetime:
    """Return `value` in UTC, truncated to the start of its minute."""
    return ensure_utc(value).replace(second=0, microsecond=0)
