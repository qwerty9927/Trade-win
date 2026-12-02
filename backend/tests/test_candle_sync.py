"""Pure planning of the 1m candle fetch windows for one market."""

import itertools
from datetime import UTC, datetime, timedelta

from domain.constants.candle_sync import CANDLES_PER_WINDOW
from domain.services.candle_sync import plan_sync

NOW = datetime(2026, 11, 29, 12, 30, 45, tzinfo=UTC)
NOW_MINUTE = datetime(2026, 11, 29, 12, 30, tzinfo=UTC)
MINUTE = timedelta(minutes=1)
OVERLAP = timedelta(minutes=10)
LOOKBACK = timedelta(days=7)
WINDOW = timedelta(minutes=CANDLES_PER_WINDOW)


def test_new_market_fetches_one_window_ending_at_the_current_minute() -> None:
    plan = plan_sync(None, NOW, overlap=OVERLAP, lookback=LOOKBACK)

    assert plan.window_ends == (NOW_MINUTE,)
    assert plan.skipped is None


def test_steady_state_refetches_the_overlap_in_one_window() -> None:
    plan = plan_sync(NOW_MINUTE - MINUTE, NOW, overlap=OVERLAP, lookback=LOOKBACK)

    assert plan.window_ends == (NOW_MINUTE,)
    assert plan.skipped is None


def test_outage_is_split_into_contiguous_windows_oldest_first() -> None:
    synced = NOW_MINUTE - timedelta(hours=12)
    start = synced - OVERLAP

    plan = plan_sync(synced, NOW, overlap=OVERLAP, lookback=LOOKBACK)

    ends = plan.window_ends
    assert ends[0] == start + WINDOW - MINUTE
    assert ends[-1] == NOW_MINUTE
    assert all(later - earlier == WINDOW for earlier, later in itertools.pairwise(ends[:-1]))
    assert timedelta(0) < ends[-1] - ends[-2] <= WINDOW
    assert len(ends) == 3  # 730 minutes / 300 per window


def test_outage_beyond_the_lookback_is_reported_and_clamped() -> None:
    synced = NOW_MINUTE - timedelta(days=10)

    plan = plan_sync(synced, NOW, overlap=OVERLAP, lookback=LOOKBACK)

    floor = NOW_MINUTE - LOOKBACK
    assert plan.skipped == (synced - OVERLAP, floor)
    assert plan.window_ends[0] == floor + WINDOW - MINUTE
    assert plan.window_ends[-1] == NOW_MINUTE


def test_cursor_in_the_future_still_refetches_the_current_minute() -> None:
    plan = plan_sync(NOW_MINUTE + timedelta(hours=1), NOW, overlap=OVERLAP, lookback=LOOKBACK)

    assert plan.window_ends == (NOW_MINUTE,)


def test_naive_timestamps_are_treated_as_utc() -> None:
    plan = plan_sync(
        (NOW_MINUTE - MINUTE).replace(tzinfo=None),
        NOW.replace(tzinfo=None),
        overlap=OVERLAP,
        lookback=LOOKBACK,
    )

    assert plan.window_ends == (NOW_MINUTE,)
