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

# 2. Backend → http://localhost:8000/api/v1/health
cd backend && cp .env.example .env && uv sync && uv run tradewin-backend
# or with auto-reload in dev:
cd backend && uv run uvicorn main:app --reload --port 8000

# 3. Frontend → http://localhost:3000
cd frontend && cp .env.example .env.local && npm install && npm run dev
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
│   └── test_mongo_repository.py  # MongoDB integration tests (requires MONGODB_TEST_URL)
└── src/
    ├── main.py                   # startup: env, logging, lifespan, Uvicorn
    ├── config/settings.py        # Settings from env (validated at startup)
    ├── api/                      # HTTP layer
    │   ├── routes.py             # create_app(): routers, exception handlers, CORS
    │   ├── middleware/           # cors.py, body_limit.py
    │   ├── handlers/             # health_handler.py, market_handler.py, watchlist_handler.py
    │   ├── dto/                  # watchlist.py, market.py, health.py, common.py
    │   ├── error_response.py     # DomainError/AppError/404/422 -> enveloped JSON
    │   └── state.py              # AppState + FastAPI Depends providers
    ├── application/
    │   ├── ports/                # WatchlistRepository, MarketDataProvider, DatabaseHealth Protocols
    │   ├── services/             # MarketService, WatchlistService
    │   └── use_cases/            # CreateWatchlist
    ├── domain/
    │   ├── entities/             # market.py, watchlist.py
    │   ├── value_objects/        # WatchlistName, Symbol, ProductId, Interval
    │   └── errors.py             # DomainError hierarchy
    ├── infrastructure/
    │   ├── database/mongo.py     # client, indexes, health ping
    │   ├── repositories/         # MongoWatchlistRepository (implements port)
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

## Checks

```bash
cd backend && .venv/bin/ruff check src tests && .venv/bin/ruff format --check src tests && .venv/bin/mypy src tests && .venv/bin/pytest
MONGODB_TEST_URL=mongodb://localhost:27017 .venv/bin/pytest -m integration   # needs Mongo
cd frontend && npm run test:coverage && npm run lint && npm run typecheck && npm run build
```
