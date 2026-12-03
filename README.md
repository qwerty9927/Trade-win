# Trade-win

Monorepo with two apps side by side:

| Folder | Stack |
|---|---|
| [`backend/`](backend) | Python 3.12 · FastAPI · Pydantic · PyMongo (`AsyncMongoClient`) · `httpx` |
| [`frontend/`](frontend) | Next.js 16 (App Router, TypeScript, Tailwind v4) · Vitest |

## Quick start

```bash
# 1. MongoDB (and optionally the API) via Docker
docker compose up -d mongo

# 2. Backend API → http://localhost:8000/api/v1/health
cd backend && cp .env.example .env && uv sync && uv run tradewin-backend
# or with auto-reload in dev:
cd backend && uv run uvicorn main:app --reload --port 8000

# 2b. Optional candle collector worker (set COLLECTOR_ENABLED=true in backend/.env)
cd backend && uv run tradewin-worker

# 3. Frontend → http://localhost:3000
cd frontend && cp .env.example .env.local && pnpm install && pnpm dev
```

## Backend layout

```text
backend/
├── pyproject.toml
├── .env                          # local settings (copy of .env.example, git-ignored)
├── migrations/                   # MongoDB index notes / one-off data scripts
├── tests/
│   ├── conftest.py               # fakes + ASGI request helper
│   ├── fixtures/coinbase/        # captured Coinbase payloads
│   ├── test_health_check.py      # /health + 404 fallback + CORS
│   ├── test_watchlist_api.py     # watchlist HTTP flows (in-memory repository)
│   ├── test_market_api.py        # market HTTP flows (fake provider)
│   ├── test_coinbase_client.py   # Coinbase REST adapter tests (MockTransport)
│   ├── test_coinbase_wire.py     # wire format parsing unit tests
│   ├── test_domain.py            # domain entity & value object tests
│   ├── test_dto.py               # DTO validation & formatting tests
│   ├── test_settings.py          # settings parsing tests
│   ├── test_candle_sync.py       # 1m candle window planning (pure)
│   ├── test_sync_candles.py      # SyncCandles use case (fakes)
│   ├── test_candle_collector.py  # CandleCollector background loop (fakes)
│   ├── test_decimal128.py        # exact Decimal <-> Decimal128 conversion
│   ├── test_mongo_repository.py  # MongoDB integration tests (requires MONGODB_TEST_URL)
│   └── test_candle_store.py      # candle/collector-state MongoDB integration tests
└── src/
    ├── main.py                   # API startup: env, logging, lifespan, Uvicorn
    ├── background_service/       # APScheduler candle sync worker (tradewin-worker)
    │   ├── main.py               # worker bootstrap, signal handling, lifespan
    │   ├── scheduler.py          # AsyncIOScheduler wrapper
    │   └── jobs/                 # SyncCandlesJob
    ├── config/settings.py        # Settings from env (validated at startup)
    ├── api/                      # HTTP layer
    │   ├── routes.py             # create_app(): routers, exception handlers, CORS
    │   ├── middleware/           # cors.py, body_limit.py
    │   ├── handlers/             # health_handler.py, market_handler.py, watchlist_handler.py
    │   ├── dto/                  # watchlist.py, market.py, health.py, common.py
    │   ├── error_response.py     # DomainError/AppError/404/422 -> enveloped JSON
    │   └── state.py              # AppState + FastAPI Depends providers
    ├── application/
    │   ├── ports/                # repositories, MarketDataProvider, MarketFeed, DatabaseHealth
    │   ├── services/             # MarketService, WatchlistService, LiveMarketHub, CandleCollector
    │   └── use_cases/            # CreateWatchlist, SyncCandles
    ├── domain/
    │   ├── entities/             # market.py, watchlist.py
    │   ├── services/             # candle_sync.py (pure 1m window planning)
    │   ├── value_objects/        # WatchlistName, Symbol, ProductId, Interval
    │   └── errors.py             # DomainError hierarchy
    ├── infrastructure/
    │   ├── database/             # mongo.py (client, health), decimal128.py
    │   ├── repositories/         # Mongo watchlist, candle and collector-state repositories
    │   └── external/coinbase/    # CoinbaseClient + wire parsing
    └── shared/
        ├── errors.py             # AppError (DatabaseError, UpstreamError)
        ├── helpers.py            # framework-agnostic string, decimal, and UTC helpers
        ├── pagination.py         # Pagination, DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE
        └── response.py           # ApiResponse envelope, PageMeta
```

Dependencies point inward: `api` → `application` → `domain`; `infrastructure` implements
`application.ports`; `domain` and `application` never import FastAPI or PyMongo.

All responses use one envelope: `{ "success", "data", "error", "meta" }`.

## Candle collection

With `COLLECTOR_ENABLED=true` the backend stores Coinbase's 1-minute candles in MongoDB
(`candles`) for every pair being viewed live plus every pair in a watchlist. Each pass
(`COLLECTOR_INTERVAL_SECS`, default 60, 10–3600) resumes 10 minutes before the last stored
minute and fills any minutes missed while the backend was down, up to
`COLLECTOR_LOOKBACK_DAYS` (default 7, max 365) back; older gaps are logged as warnings. A new
pair starts with its last 5 hours. Long refills are spread over passes (at most 60 hours per
pair per pass). One request returns 300 candles, so in steady state each pass rewrites the
latest 5 hours: Coinbase sometimes revises recent minutes, and the stored copy follows those
revisions. At most `COLLECTOR_MAX_PRODUCTS` (default 50, max 200) pairs are collected, viewed
pairs first. Enable it on one instance only. Personal use only (Coinbase Market Data Terms).

## Trade journal

Record your own fills and get realized and unrealized P&L per pair. **Not tax advice:**
the figures are for your own tracking, and tax rules on cost basis and fees differ by
country and platform. Background: [docs/research/trading-pnl.md](docs/research/trading-pnl.md).

| Endpoint | Purpose |
|---|---|
| `POST /api/v1/fills` | Record a fill: `trade_id`, `product_id`, `side` (`BUY`/`SELL`), `price`, `size`, `commission` (quote currency), `trade_time`, `trade_type`, `original_trade_id`. Decimals may be sent as strings. 201 when new; 200 when the same trade is sent again; 409 when the `trade_id` is taken by different data |
| `GET /api/v1/fills?product_id=&page=&limit=` | Fills, newest trade time first |
| `GET /api/v1/fills/{trade_id}` | One fill |
| `GET /api/v1/pnl/{product_id}?method=fifo\|average&fee_mode=in_basis\|realized&market_price=` | Position, cost basis, average cost, realized P&L, fees and (with `market_price`) unrealized P&L. `open_lots` lists the remaining FIFO lots |

- **Lots, not a running average.** Every buy is stored as a fill; FIFO and average cost are
  both computed from the same fills, so switching method needs no migration.
- **Fees are an explicit setting.** `in_basis` (default, Coinbase consumer style) adds buy
  fees to the lot cost and subtracts sell fees from proceeds. `realized` (Kraken style) keeps
  fees out of cost basis and books each fee as a realized loss. Total P&L is the same.
- **Adjustments.** A `REVERSAL` cancels the fill named by `original_trade_id`; a
  `CORRECTION` replaces its side, price, size and commission and keeps its trade time.
- A sell larger than the position at that time makes `/pnl` return 409: record the missing
  buys first. Money figures are rounded half-even to 8 decimal places.
- Importing fills from Coinbase is not built yet. `application/ports/fills_importer.py`
  defines the port for it; an importer would need an API key with `view` permission, kept
  in an env var.

## Checks

```bash
cd backend && .venv/bin/ruff check src tests && .venv/bin/ruff format --check src tests && .venv/bin/mypy src tests && .venv/bin/pytest
MONGODB_TEST_URL=mongodb://localhost:27017 .venv/bin/pytest -m integration   # needs Mongo
cd frontend && pnpm test:coverage && pnpm lint && pnpm typecheck && pnpm build
```
