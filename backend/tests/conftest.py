"""Shared test fakes and ASGI request helpers for backend tests."""

import asyncio
import json
import os
from collections.abc import AsyncIterator, Sequence
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from pathlib import Path
from typing import Any

import httpx
import pytest
from bson import ObjectId
from fastapi import FastAPI
from pymongo import ASCENDING, DESCENDING
from pymongo.asynchronous.database import AsyncDatabase

from api.routes import create_app
from api.state import AppState
from application.ports.fill_repository import FillRepository
from application.ports.futures_fill_repository import FuturesFillRepository
from application.ports.market_data_provider import MarketDataProvider
from application.ports.market_feed import FeedEvent, MarketFeed
from application.services.drawing_service import DrawingService
from application.services.fill_service import FillService
from application.services.futures_fill_service import FuturesFillService
from application.services.futures_position_service import FuturesPositionService
from application.services.live_market_hub import LiveMarketHub
from application.services.market_service import MarketService
from application.services.pnl_service import PnlService
from application.services.watchlist_service import WatchlistService
from application.use_cases.create_drawing import CreateDrawing
from application.use_cases.create_watchlist import CreateWatchlist
from application.use_cases.get_candles import GetCandles
from application.use_cases.record_fill import RecordFill
from application.use_cases.record_futures_fill import RecordFuturesFill
from config.settings import Settings
from domain.entities.drawing import Drawing, DrawingChanges, NewDrawing
from domain.entities.fill import Fill, NewFill
from domain.entities.futures_fill import FuturesFill, NewFuturesFill
from domain.entities.market import Candle, Market, MarketStats
from domain.entities.watchlist import NewWatchlist, Watchlist, WatchlistChanges
from domain.errors import ConflictError
from domain.services.candle_rollup import roll_up
from domain.value_objects.interval import Interval
from domain.value_objects.product_id import ProductId
from domain.value_objects.trade import TradeId
from infrastructure.database.mongo import (
    MongoHealth,
    create_client,
    get_database,
)
from infrastructure.repositories.candle_repository_impl import CANDLE_COLLECTION
from infrastructure.repositories.drawing_repository_impl import DRAWING_COLLECTION
from infrastructure.repositories.fill_repository_impl import FILL_COLLECTION
from infrastructure.repositories.futures_fill_repository_impl import FUTURES_FILL_COLLECTION
from infrastructure.repositories.watchlist_repository_impl import WATCHLIST_COLLECTION
from shared.errors import DatabaseError, UpstreamError

API = "/api/v1"
FIXTURES_DIR = Path(__file__).parent / "fixtures" / "coinbase"
TEST_ENV: dict[str, str] = {
    "BIND_ADDR": "127.0.0.1:8000",
    "MONGODB_URL": "mongodb://localhost:27017",
    "MONGODB_DB_NAME": "tradewin",
    "MONGODB_SERVER_SELECTION_TIMEOUT_MS": "5000",
    "CORS_ORIGINS": '["http://localhost:3000"]',
    "LOG_LEVEL": "INFO",
    "COINBASE_REST_URL": "https://api.exchange.coinbase.com",
    "MARKET_DATA_TIMEOUT_MS": "10000",
    "MARKETS_CACHE_TTL_SECS": "3600",
    "COINBASE_WS_URL": "wss://ws-feed.exchange.coinbase.com",
    "LIVE_MAX_VIEWERS": "100",
    "LIVE_MAX_VIEWERS_PER_CLIENT": "10",
    "COLLECTOR_ENABLED": "false",
    "COLLECTOR_INTERVAL_SECS": "60",
    "COLLECTOR_MAX_PRODUCTS": "50",
    "COLLECTOR_LOOKBACK_DAYS": "7",
}


class InMemoryWatchlistRepository:
    """In-memory `WatchlistRepository` fake for HTTP API tests."""

    def __init__(self) -> None:
        self._items: list[Watchlist] = []
        self._next_id = 0

    async def list_page(self, skip: int, limit: int) -> tuple[list[Watchlist], int]:
        newest_first = list(reversed(self._items))
        return (newest_first[skip : skip + limit], len(self._items))

    async def get(self, watchlist_id: str) -> Watchlist | None:
        for item in self._items:
            if item.id == watchlist_id:
                return item
        return None

    async def create(self, new: NewWatchlist) -> Watchlist:
        if any(item.name == new.name for item in self._items):
            raise ConflictError.watchlist_name_taken(new.name)
        self._next_id += 1
        now = datetime.now(UTC)
        created = Watchlist(
            id=f"{self._next_id:024x}",
            name=new.name,
            symbols=list(new.symbols),
            created_at=now,
            updated_at=now,
        )
        self._items.append(created)
        return created

    async def update(self, watchlist_id: str, changes: WatchlistChanges) -> Watchlist | None:
        current = await self.get(watchlist_id)
        if current is None:
            return None
        if changes.name is not None and any(
            item.name == changes.name and item.id != watchlist_id for item in self._items
        ):
            raise ConflictError.watchlist_name_taken(changes.name)
        updated = Watchlist(
            id=current.id,
            name=current.name if changes.name is None else changes.name,
            symbols=list(current.symbols) if changes.symbols is None else list(changes.symbols),
            created_at=current.created_at,
            updated_at=datetime.now(UTC),
        )
        self._items = [updated if item.id == watchlist_id else item for item in self._items]
        return updated

    async def delete(self, watchlist_id: str) -> bool:
        before = len(self._items)
        self._items = [item for item in self._items if item.id != watchlist_id]
        return len(self._items) != before

    async def distinct_symbols(self) -> list[str]:
        return sorted({symbol for item in self._items for symbol in item.symbols})


class InMemoryDrawingRepository:
    """In-memory `DrawingRepository` fake for HTTP API tests."""

    def __init__(self) -> None:
        self._items: list[Drawing] = []
        self._next_id = 0

    async def list_for_product(
        self,
        product_id: ProductId,
        interval: Interval | None,
        skip: int,
        limit: int,
    ) -> tuple[list[Drawing], int]:
        matching = [
            item
            for item in reversed(self._items)
            if item.product_id == product_id
            and (interval is None or item.interval is None or item.interval == interval)
        ]
        return (matching[skip : skip + limit], len(matching))

    async def get(self, drawing_id: str) -> Drawing | None:
        for item in self._items:
            if item.id == drawing_id:
                return item
        return None

    async def create(self, new: NewDrawing) -> Drawing:
        self._next_id += 1
        now = datetime.now(UTC)
        created = Drawing(
            id=f"{self._next_id:024x}",
            product_id=new.product_id,
            interval=new.interval,
            tool=new.tool,
            anchors=list(new.anchors),
            style=new.style,
            label=new.label,
            locked=new.locked,
            visible=new.visible,
            created_at=now,
            updated_at=now,
        )
        self._items.append(created)
        return created

    async def update(self, drawing_id: str, changes: DrawingChanges) -> Drawing | None:
        current = await self.get(drawing_id)
        if current is None:
            return None
        next_label = (
            None
            if changes.clear_label
            else (current.label if changes.label is None else changes.label)
        )
        updated = Drawing(
            id=current.id,
            product_id=current.product_id,
            interval=current.interval,
            tool=current.tool,
            anchors=list(current.anchors) if changes.anchors is None else list(changes.anchors),
            style=current.style if changes.style is None else changes.style,
            label=next_label,
            locked=current.locked if changes.locked is None else changes.locked,
            visible=current.visible if changes.visible is None else changes.visible,
            created_at=current.created_at,
            updated_at=datetime.now(UTC),
        )
        self._items = [updated if item.id == drawing_id else item for item in self._items]
        return updated

    async def delete(self, drawing_id: str) -> bool:
        before = len(self._items)
        self._items = [item for item in self._items if item.id != drawing_id]
        return len(self._items) != before

    async def delete_for_product(self, product_id: ProductId) -> int:
        before = len(self._items)
        self._items = [item for item in self._items if item.product_id != product_id]
        return before - len(self._items)

    async def set_visibility_for_product(self, product_id: ProductId, visible: bool) -> int:
        updated = 0
        now = datetime.now(UTC)
        next_items: list[Drawing] = []

        for item in self._items:
            if item.product_id == product_id and item.visible != visible:
                updated += 1
                next_items.append(
                    Drawing(
                        id=item.id,
                        product_id=item.product_id,
                        interval=item.interval,
                        tool=item.tool,
                        anchors=item.anchors,
                        style=item.style,
                        label=item.label,
                        locked=item.locked,
                        visible=visible,
                        created_at=item.created_at,
                        updated_at=now,
                    )
                )
            else:
                next_items.append(item)
        self._items = next_items
        return updated


class InMemoryFillRepository:
    """In-memory `FillRepository` fake keyed by trade id, like the Mongo `_id`."""

    def __init__(self) -> None:
        self._items: dict[TradeId, Fill] = {}

    async def get(self, trade_id: TradeId) -> Fill | None:
        return self._items.get(trade_id)

    async def insert(self, new: NewFill) -> Fill | None:
        if new.trade_id in self._items:
            return None
        created = Fill(
            trade_id=new.trade_id,
            product_id=new.product_id,
            side=new.side,
            price=new.price,
            size=new.size,
            commission=new.commission,
            trade_time=new.trade_time,
            trade_type=new.trade_type,
            original_trade_id=new.original_trade_id,
            created_at=datetime.now(UTC),
        )
        self._items = {**self._items, new.trade_id: created}
        return created

    async def list_page(
        self, product_id: ProductId | None, skip: int, limit: int
    ) -> tuple[list[Fill], int]:
        matching = self._sorted(product_id)[::-1]
        return (matching[skip : skip + limit], len(matching))

    async def list_for_product(self, product_id: ProductId, limit: int) -> list[Fill]:
        return self._sorted(product_id)[:limit]

    def _sorted(self, product_id: ProductId | None) -> list[Fill]:
        return sorted(
            (
                item
                for item in self._items.values()
                if product_id is None or item.product_id == product_id
            ),
            key=lambda item: (item.trade_time, item.trade_id.value),
        )


def fill_state(repository: FillRepository | None = None) -> dict[str, Any]:
    """Return the trade journal `AppState` fields backed by `repository` (or a fresh fake)."""
    resolved = InMemoryFillRepository() if repository is None else repository
    return {
        "fills": FillService(resolved),
        "record_fill": RecordFill(resolved),
        "pnl": PnlService(resolved),
    }


class InMemoryFuturesFillRepository:
    """In-memory `FuturesFillRepository` fake keyed by trade id, like the Mongo `_id`."""

    def __init__(self) -> None:
        self._items: dict[TradeId, FuturesFill] = {}

    async def get(self, trade_id: TradeId) -> FuturesFill | None:
        return self._items.get(trade_id)

    async def insert(self, new: NewFuturesFill) -> FuturesFill | None:
        if new.trade_id in self._items:
            return None
        created = FuturesFill(
            trade_id=new.trade_id,
            product_id=new.product_id,
            side=new.side,
            price=new.price,
            size=new.size,
            commission=new.commission,
            leverage=new.leverage,
            trade_time=new.trade_time,
            trade_type=new.trade_type,
            original_trade_id=new.original_trade_id,
            created_at=datetime.now(UTC),
        )
        self._items = {**self._items, new.trade_id: created}
        return created

    async def list_page(
        self, product_id: ProductId | None, skip: int, limit: int
    ) -> tuple[list[FuturesFill], int]:
        matching = self._sorted(product_id)[::-1]
        return (matching[skip : skip + limit], len(matching))

    async def list_for_product(self, product_id: ProductId, limit: int) -> list[FuturesFill]:
        return self._sorted(product_id)[:limit]

    def _sorted(self, product_id: ProductId | None) -> list[FuturesFill]:
        return sorted(
            (
                item
                for item in self._items.values()
                if product_id is None or item.product_id == product_id
            ),
            key=lambda item: (item.trade_time, item.trade_id.value),
        )


def futures_fill_state(repository: FuturesFillRepository | None = None) -> dict[str, Any]:
    """Return the futures journal `AppState` fields backed by `repository` (or a fresh fake)."""
    resolved = InMemoryFuturesFillRepository() if repository is None else repository
    return {
        "futures_fills": FuturesFillService(resolved),
        "record_futures_fill": RecordFuturesFill(resolved),
        "futures_position": FuturesPositionService(resolved),
    }


class FakeHealth:
    """In-memory `DatabaseHealth` fake."""

    def __init__(self, up: bool = True) -> None:
        self.up = up

    async def ping(self) -> bool:
        return self.up


class FakeMarketDataProvider:
    """Serves BTC-USD, ETH-USD, ETH-EUR, and SOL-USD and counts provider calls."""

    def __init__(self, *, failing: bool = False) -> None:
        self.failing = failing
        self.list_calls = 0
        self.stats_calls = 0

    async def list_markets(self) -> list[Market]:
        self.list_calls += 1
        self._check()
        return [
            _make_market("SOL-USD", "Solana", "US Dollar"),
            _make_market("ETH-EUR", "Ether", "Euro"),
            _make_market("BTC-USD", "Bitcoin", "US Dollar"),
            _make_market("ETH-USD", "Ether", "US Dollar"),
        ]

    async def get_candles(
        self,
        product: ProductId,
        interval: Interval,
        end: datetime | None,
    ) -> list[Candle]:
        self._check()
        return [
            _make_candle(0, interval, "105"),
            _make_candle(1, interval, "95.5"),
        ]

    async def get_stats(self, product: ProductId) -> MarketStats:
        self.stats_calls += 1
        self._check()
        return MarketStats(
            open=Decimal("200"),
            high=Decimal("210"),
            low=Decimal("190"),
            last=Decimal("190"),
            volume=Decimal("12.5"),
        )

    def _check(self) -> None:
        if self.failing:
            raise UpstreamError("provider down")


class ScriptedCandleProvider(FakeMarketDataProvider):
    """Returns the last two 1m candles of each requested window and records every call."""

    def __init__(self, *, failing_products: frozenset[ProductId] = frozenset()) -> None:
        super().__init__()
        self.failing_products = failing_products
        self.candle_calls: list[tuple[ProductId, Interval, datetime | None]] = []

    async def get_candles(
        self,
        product: ProductId,
        interval: Interval,
        end: datetime | None,
    ) -> list[Candle]:
        self.candle_calls.append((product, interval, end))
        if product in self.failing_products:
            raise UpstreamError(f"{product} unavailable")
        last = end if end is not None else datetime(2026, 11, 29, tzinfo=UTC)
        step = timedelta(seconds=interval.seconds)
        return [
            Candle(
                last - step, Decimal("1"), Decimal("2"), Decimal("1"), Decimal("2"), Decimal("3")
            ),
            Candle(last, Decimal("2"), Decimal("3"), Decimal("1"), Decimal("1.5"), Decimal("4")),
        ]


class InMemoryCandleRepository:
    """In-memory `CandleRepository` keyed like the unique Mongo index."""

    def __init__(self) -> None:
        self.rows: dict[tuple[ProductId, Interval, datetime], Candle] = {}
        self.failing = False

    async def upsert_many(
        self, product: ProductId, interval: Interval, candles: Sequence[Candle]
    ) -> None:
        if self.failing:
            raise DatabaseError("database down")
        self.rows = {**self.rows, **{(product, interval, c.time): c for c in candles}}

    async def find_range(
        self, product: ProductId, interval: Interval, start: datetime, end: datetime
    ) -> list[Candle]:
        self._check()
        minutes = [c for c in self._minutes(product) if start <= c.time <= end]
        return roll_up(minutes, interval)

    async def earliest_time(self, product: ProductId) -> datetime | None:
        self._check()
        return min((c.time for c in self._minutes(product)), default=None)

    def _minutes(self, product: ProductId) -> list[Candle]:
        return [c for (p, i, _), c in self.rows.items() if p == product and i == Interval.M1]

    def _check(self) -> None:
        if self.failing:
            raise DatabaseError("database down")


class InMemoryCollectorState:
    """In-memory `CollectorStateRepository`."""

    def __init__(self) -> None:
        self.synced: dict[ProductId, datetime] = {}

    async def get(self, product: ProductId) -> datetime | None:
        return self.synced.get(product)

    async def set(self, product: ProductId, synced_through: datetime) -> None:
        self.synced = {**self.synced, product: synced_through}


def market_state(
    provider: MarketDataProvider | None = None,
    *,
    ttl_secs: float = 60.0,
    candles: InMemoryCandleRepository | None = None,
    collector_state: InMemoryCollectorState | None = None,
) -> dict[str, Any]:
    """Return the market `AppState` fields over `provider` and in-memory candle history."""
    resolved_provider = FakeMarketDataProvider() if provider is None else provider
    markets = MarketService(resolved_provider, ttl_secs=ttl_secs)
    get_candles = GetCandles(
        markets,
        InMemoryCandleRepository() if candles is None else candles,
        InMemoryCollectorState() if collector_state is None else collector_state,
        resolved_provider,
        lookback=timedelta(days=7),
    )
    return {"markets": markets, "get_candles": get_candles}


class FakeFeed:
    """In-memory `MarketFeed`: records product sets and replays `script` on first demand."""

    def __init__(self, script: list[FeedEvent] | None = None) -> None:
        self.product_sets: list[frozenset[ProductId]] = []
        self._script = list(script or [])
        self._queue: asyncio.Queue[FeedEvent | None] = asyncio.Queue()

    def set_products(self, products: frozenset[ProductId]) -> None:
        self.product_sets.append(products)
        if products and self._script:
            for event in self._script:
                self._queue.put_nowait(event)
            self._script = []

    async def events(self) -> AsyncIterator[FeedEvent]:
        while True:
            event = await self._queue.get()
            if event is None:
                return
            yield event

    async def aclose(self) -> None:
        self._queue.put_nowait(None)

    def push(self, event: FeedEvent) -> None:
        """Emit an event from the same event loop as the hub."""
        self._queue.put_nowait(event)


def make_test_settings(**overrides: str) -> Settings:
    """Build `Settings` from `TEST_ENV` with per-test string overrides."""
    env = {**TEST_ENV, **overrides}
    return Settings.from_lookup(env.get)


def build_test_app(
    *,
    database_up: bool = True,
    provider: MarketDataProvider | None = None,
    ttl_secs: float = 60.0,
    feed: MarketFeed | None = None,
    max_viewers: int = 10,
    max_per_client: int = 10,
    fill_repository: FillRepository | None = None,
    futures_fill_repository: FuturesFillRepository | None = None,
    candles: InMemoryCandleRepository | None = None,
    collector_state: InMemoryCollectorState | None = None,
) -> FastAPI:
    """Construct the FastAPI app backed by in-memory test fakes."""
    repository = InMemoryWatchlistRepository()
    drawing_repository = InMemoryDrawingRepository()
    resolved_feed = FakeFeed() if feed is None else feed
    state = AppState(
        live=LiveMarketHub(
            resolved_feed, max_viewers, max_viewers_per_client=max_per_client, linger_secs=0.0
        ),
        **market_state(
            provider, ttl_secs=ttl_secs, candles=candles, collector_state=collector_state
        ),
        watchlists=WatchlistService(repository),
        create_watchlist=CreateWatchlist(repository),
        drawings=DrawingService(drawing_repository),
        create_drawing=CreateDrawing(drawing_repository),
        database_health=FakeHealth(up=database_up),
        **fill_state(fill_repository),
        **futures_fill_state(futures_fill_repository),
    )
    return create_app(state, ["http://localhost:3000"])


async def send_request(
    app: FastAPI,
    method: str,
    uri: str,
    body: dict[str, Any] | None = None,
    headers: dict[str, str] | None = None,
) -> tuple[int, Any]:
    """Send an in-process JSON ASGI request and return `(status_code, parsed_json_or_none)`."""
    transport = httpx.ASGITransport(app=app)
    request_headers = dict(headers) if headers is not None else {}
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        if body is not None:
            response = await client.request(method, uri, json=body, headers=request_headers)
        else:
            response = await client.request(method, uri, headers=request_headers)

    if not response.content:
        return (response.status_code, None)
    return (response.status_code, json.loads(response.text))


async def send_raw_request(
    app: FastAPI,
    method: str,
    uri: str,
    content: bytes,
    headers: dict[str, str] | None = None,
) -> tuple[int, Any]:
    """Send an in-process raw-byte ASGI request and return `(status_code, json_or_none)`."""
    transport = httpx.ASGITransport(app=app)
    request_headers = dict(headers) if headers is not None else {}
    request_headers.setdefault("Content-Type", "application/json")
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        response = await client.request(method, uri, content=content, headers=request_headers)

    if not response.content:
        return (response.status_code, None)
    return (response.status_code, json.loads(response.text))


@asynccontextmanager
async def mongo_test_database() -> AsyncIterator[AsyncDatabase[dict[str, object]]]:
    """Yield a fresh, indexed MongoDB database that is dropped afterwards.

    Skips the test unless `MONGODB_TEST_URL` is set.
    """
    url = os.environ.get("MONGODB_TEST_URL", "").strip()
    if not url:
        pytest.skip("needs MongoDB; set MONGODB_TEST_URL to run integration tests")

    db_name = f"test_{ObjectId()}"
    settings = make_test_settings(
        MONGODB_URL=url,
        MONGODB_DB_NAME=db_name,
        MONGODB_SERVER_SELECTION_TIMEOUT_MS="3000",
    )
    client = create_client(settings)
    db = get_database(client, settings)
    reachable = False
    try:
        reachable = await MongoHealth(db).ping()
        if not reachable:
            pytest.fail("MongoDB not reachable")
        await _create_test_indexes(db)
        yield db
    finally:
        if reachable:
            await client.drop_database(db_name)
        await client.close()


def load_fixture_text(name: str) -> str:
    """Read raw JSON fixture text from `tests/fixtures/coinbase/`."""
    return (FIXTURES_DIR / name).read_text(encoding="utf-8")


async def _create_test_indexes(db: AsyncDatabase[dict[str, object]]) -> None:
    watchlists = db.get_collection(WATCHLIST_COLLECTION)
    await watchlists.create_index([("name", ASCENDING)], unique=True)
    await watchlists.create_index([("created_at", DESCENDING), ("_id", DESCENDING)])
    candles = db.get_collection(CANDLE_COLLECTION)
    await candles.create_index(
        [("product_id", ASCENDING), ("interval", ASCENDING), ("time", ASCENDING)],
        unique=True,
    )
    drawings = db.get_collection(DRAWING_COLLECTION)
    await drawings.create_index(
        [("product_id", ASCENDING), ("created_at", DESCENDING), ("_id", DESCENDING)]
    )
    fills = db.get_collection(FILL_COLLECTION)
    await fills.create_index(
        [("product_id", ASCENDING), ("trade_time", ASCENDING), ("_id", ASCENDING)]
    )
    await fills.create_index([("trade_time", DESCENDING), ("_id", DESCENDING)])
    futures_fills = db.get_collection(FUTURES_FILL_COLLECTION)
    await futures_fills.create_index(
        [("product_id", ASCENDING), ("trade_time", ASCENDING), ("_id", ASCENDING)]
    )
    await futures_fills.create_index([("trade_time", DESCENDING), ("_id", DESCENDING)])


def _make_market(product_id: str, base_name: str, quote_name: str) -> Market:
    return Market(
        id=ProductId.parse(product_id),
        base_name=base_name,
        quote_name=quote_name,
        price_increment=Decimal("0.01"),
    )


def _make_candle(index: int, interval: Interval, close: str) -> Candle:
    return Candle(
        time=datetime.fromtimestamp(1_795_824_000 + index * interval.seconds, tz=UTC),
        open=Decimal("100"),
        high=Decimal("110"),
        low=Decimal("90"),
        close=Decimal(close),
        volume=Decimal("1.5"),
    )
