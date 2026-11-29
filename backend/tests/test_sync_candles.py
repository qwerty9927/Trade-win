"""`SyncCandles`: fetch 1m windows, store them, and advance the resume point."""

import logging
from dataclasses import replace
from datetime import UTC, datetime, timedelta

import pytest

from application.use_cases.sync_candles import SyncCandles
from conftest import InMemoryCandleRepository, InMemoryCollectorState, ScriptedCandleProvider
from domain.value_objects.interval import Interval
from domain.value_objects.product_id import ProductId
from shared.errors import DatabaseError, UpstreamError

BTC = ProductId.parse("BTC-USD")
NOW = datetime(2026, 11, 29, 12, 30, 45, tzinfo=UTC)
NOW_MINUTE = datetime(2026, 11, 29, 12, 30, tzinfo=UTC)


def _sync(
    provider: ScriptedCandleProvider,
    candles: InMemoryCandleRepository,
    state: InMemoryCollectorState,
    *,
    max_windows: int = 12,
) -> SyncCandles:
    return SyncCandles(
        provider,
        candles,
        state,
        overlap=timedelta(minutes=10),
        lookback=timedelta(days=7),
        request_pause_secs=0.0,
        max_windows_per_run=max_windows,
    )


async def test_new_market_stores_one_window_and_records_the_resume_point() -> None:
    provider, candles, state = (
        ScriptedCandleProvider(),
        InMemoryCandleRepository(),
        InMemoryCollectorState(),
    )

    result = await _sync(provider, candles, state).execute(BTC, NOW)

    assert provider.candle_calls == [(BTC, Interval.M1, NOW_MINUTE)]
    assert set(candles.rows) == {
        (BTC, Interval.M1, NOW_MINUTE - timedelta(minutes=1)),
        (BTC, Interval.M1, NOW_MINUTE),
    }
    assert state.synced[BTC] == NOW_MINUTE
    assert result.requests == 1
    assert result.stored == 2


async def test_repeat_runs_overwrite_instead_of_duplicating() -> None:
    provider, candles, state = (
        ScriptedCandleProvider(),
        InMemoryCandleRepository(),
        InMemoryCollectorState(),
    )
    sync = _sync(provider, candles, state)

    await sync.execute(BTC, NOW)
    await sync.execute(BTC, NOW)

    assert len(candles.rows) == 2


async def test_resume_after_an_outage_walks_every_window_forward() -> None:
    provider, candles, state = (
        ScriptedCandleProvider(),
        InMemoryCandleRepository(),
        InMemoryCollectorState(),
    )
    await state.set(BTC, NOW_MINUTE - timedelta(hours=12))

    result = await _sync(provider, candles, state).execute(BTC, NOW)

    ends = [end for _, _, end in provider.candle_calls if end is not None]
    assert result.requests == 3
    assert ends == sorted(ends)
    assert ends[-1] == NOW_MINUTE
    assert state.synced[BTC] == NOW_MINUTE


async def test_upstream_failure_keeps_progress_from_earlier_windows() -> None:
    provider, candles, state = (
        ScriptedCandleProvider(),
        InMemoryCandleRepository(),
        InMemoryCollectorState(),
    )
    await state.set(BTC, NOW_MINUTE - timedelta(hours=12))
    sync = _sync(provider, candles, state)
    original = provider.get_candles
    calls = 0

    async def fail_on_second(*args: object) -> object:
        nonlocal calls
        calls += 1
        if calls == 2:
            raise UpstreamError("boom")
        return await original(*args)  # type: ignore[arg-type]

    provider.get_candles = fail_on_second  # type: ignore[method-assign,assignment]

    with pytest.raises(UpstreamError):
        await sync.execute(BTC, NOW)

    first_end = provider.candle_calls[0][2]
    assert state.synced[BTC] == first_end


async def test_database_failure_does_not_advance_the_resume_point() -> None:
    provider, candles, state = (
        ScriptedCandleProvider(),
        InMemoryCandleRepository(),
        InMemoryCollectorState(),
    )
    candles.failing = True

    with pytest.raises(DatabaseError):
        await _sync(provider, candles, state).execute(BTC, NOW)

    assert BTC not in state.synced


async def test_gap_older_than_the_lookback_is_logged(caplog: pytest.LogCaptureFixture) -> None:
    provider, candles, state = (
        ScriptedCandleProvider(),
        InMemoryCandleRepository(),
        InMemoryCollectorState(),
    )
    await state.set(BTC, NOW_MINUTE - timedelta(days=10))

    with caplog.at_level(logging.WARNING):
        result = await _sync(provider, candles, state).execute(BTC, NOW)

    assert result.skipped is not None
    assert "older than the lookback" in caplog.text
    assert "BTC-USD" in caplog.text


async def test_long_backfill_is_spread_across_runs() -> None:
    provider, candles, state = (
        ScriptedCandleProvider(),
        InMemoryCandleRepository(),
        InMemoryCollectorState(),
    )
    await state.set(BTC, NOW_MINUTE - timedelta(hours=12))
    sync = _sync(provider, candles, state, max_windows=2)

    first = await sync.execute(BTC, NOW)
    assert first.requests == 2
    assert state.synced[BTC] < NOW_MINUTE

    second = await sync.execute(BTC, NOW)
    assert second.requests >= 1
    assert state.synced[BTC] == NOW_MINUTE


async def test_candles_outside_the_requested_window_are_dropped() -> None:
    provider, candles, state = (
        ScriptedCandleProvider(),
        InMemoryCandleRepository(),
        InMemoryCollectorState(),
    )
    original = provider.get_candles

    async def with_stray(product: ProductId, interval: Interval, end: object) -> object:
        rows = await original(product, interval, end)  # type: ignore[arg-type]
        stray = replace(rows[0], time=NOW_MINUTE + timedelta(days=30))
        return [*rows, stray]

    provider.get_candles = with_stray  # type: ignore[method-assign,assignment]

    result = await _sync(provider, candles, state).execute(BTC, NOW)

    assert result.stored == 2
    assert all(time <= NOW_MINUTE for _, _, time in candles.rows)
