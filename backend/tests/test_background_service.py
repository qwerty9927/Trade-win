"""Tests for APScheduler background job, scheduler wrapper, and worker bootstrap."""

import asyncio
from datetime import UTC, datetime, timedelta

import pytest

import background_service.main as worker_main
from application.services.candle_collector import CandleCollector
from application.services.market_service import MarketService
from application.use_cases.sync_candles import SyncCandles
from background_service.jobs.sync_candles_job import SyncCandlesJob
from background_service.scheduler import SYNC_CANDLES_JOB_ID, BackgroundScheduler
from conftest import (
    InMemoryCandleRepository,
    InMemoryCollectorState,
    InMemoryWatchlistRepository,
    ScriptedCandleProvider,
    make_test_settings,
)
from domain.entities.watchlist import NewWatchlist
from domain.value_objects.product_id import ProductId
from shared.errors import DatabaseError

BTC = ProductId.parse("BTC-USD")
NOW = datetime(2026, 11, 29, 12, 30, 45, tzinfo=UTC)


class _FakeMongoClient:
    def __init__(self) -> None:
        self.closed = False

    async def close(self) -> None:
        self.closed = True


class _FakeCoinbaseClient(ScriptedCandleProvider):
    def __init__(self) -> None:
        super().__init__()
        self.closed = False

    async def aclose(self) -> None:
        self.closed = True


def _make_collector() -> tuple[
    CandleCollector,
    InMemoryWatchlistRepository,
    InMemoryCollectorState,
]:
    provider = ScriptedCandleProvider()
    candles = InMemoryCandleRepository()
    state = InMemoryCollectorState()
    watchlists = InMemoryWatchlistRepository()
    sync = SyncCandles(
        provider,
        candles,
        state,
        overlap=timedelta(minutes=10),
        lookback=timedelta(days=7),
        request_pause_secs=0.0,
    )
    collector = CandleCollector(
        sync,
        MarketService(provider, ttl_secs=60.0),
        watchlists,
        max_products=50,
        clock=lambda: NOW,
    )
    return collector, watchlists, state


async def test_sync_candles_job_isolates_app_and_unexpected_errors() -> None:
    collector, watchlists, _ = _make_collector()
    calls = 0

    async def failing_run() -> tuple[ProductId, ...]:
        nonlocal calls
        calls += 1
        if calls == 1:
            raise DatabaseError("database down")
        raise RuntimeError("unexpected failure")

    collector.run_once = failing_run  # type: ignore[method-assign]
    job = SyncCandlesJob(collector)

    await job.run()
    await job.run()

    assert calls == 2
    assert await watchlists.distinct_symbols() == []


async def test_scheduler_registers_interval_job_and_executes_periodically() -> None:
    collector, watchlists, state = _make_collector()
    await watchlists.create(NewWatchlist(name="One", symbols=["BTC-USD"]))
    original_distinct = watchlists.distinct_symbols
    calls = 0

    async def fail_first_pass() -> list[str]:
        nonlocal calls
        calls += 1
        if calls == 1:
            raise DatabaseError("database down")
        return await original_distinct()

    watchlists.distinct_symbols = fail_first_pass  # type: ignore[method-assign]
    scheduler = BackgroundScheduler(SyncCandlesJob(collector), interval_secs=0.05)

    scheduler.start()
    scheduler.start()  # idempotent
    job = scheduler.get_job(SYNC_CANDLES_JOB_ID)
    assert job is not None
    assert job.max_instances == 1
    assert job.coalesce is True

    try:
        async with asyncio.timeout(2):
            while BTC not in state.synced:
                await asyncio.sleep(0.01)
    finally:
        await scheduler.shutdown()
        await scheduler.shutdown()  # idempotent

    assert calls >= 2
    assert state.synced[BTC] == NOW.replace(second=0)


async def test_scheduler_schedules_next_run_when_not_immediate() -> None:
    collector, _, _ = _make_collector()
    scheduler = BackgroundScheduler(
        SyncCandlesJob(collector),
        interval_secs=30.0,
        run_immediately=False,
    )

    scheduler.start()
    try:
        job = scheduler.get_job(SYNC_CANDLES_JOB_ID)
        assert job is not None
        assert job.next_run_time is not None
    finally:
        await scheduler.shutdown(wait=False)


async def test_serve_worker_exits_when_collector_disabled(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def fail_if_called(*_args: object, **_kwargs: object) -> object:
        raise AssertionError("should not initialize clients when disabled")

    monkeypatch.setattr(worker_main, "create_client", fail_if_called)
    settings = make_test_settings(COLLECTOR_ENABLED="false")

    await worker_main.serve_worker(settings)


async def test_serve_worker_wires_scheduler_and_closes_clients(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fake_mongo = _FakeMongoClient()
    fake_coinbase = _FakeCoinbaseClient()
    fake_watchlists = InMemoryWatchlistRepository()
    fake_candles = InMemoryCandleRepository()
    fake_state = InMemoryCollectorState()
    await fake_watchlists.create(NewWatchlist(name="One", symbols=["BTC-USD"]))

    monkeypatch.setattr(worker_main, "create_client", lambda _settings: fake_mongo)
    monkeypatch.setattr(worker_main, "get_database", lambda _client, _settings: object())
    monkeypatch.setattr(worker_main, "CoinbaseClient", lambda *_args, **_kwargs: fake_coinbase)
    monkeypatch.setattr(worker_main, "MongoWatchlistRepository", lambda _db: fake_watchlists)
    monkeypatch.setattr(worker_main, "MongoCandleRepository", lambda _db: fake_candles)
    monkeypatch.setattr(worker_main, "MongoCollectorStateRepository", lambda _db: fake_state)

    settings = make_test_settings(
        COLLECTOR_ENABLED="true",
        COLLECTOR_INTERVAL_SECS="60",
    )
    stop_event = asyncio.Event()
    task = asyncio.create_task(worker_main.serve_worker(settings, stop_event=stop_event))

    async with asyncio.timeout(2):
        while BTC not in fake_state.synced:
            await asyncio.sleep(0.01)
    stop_event.set()
    await task

    assert fake_candles.rows
    assert fake_coinbase.closed is True
    assert fake_mongo.closed is True
