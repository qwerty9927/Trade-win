# Trade-win

Monorepo with two apps side by side:

| Folder | Stack |
|---|---|
| [`backend/`](backend) | Rust · Axum 0.8 · Tokio · MongoDB (official `mongodb` 3 driver) |
| [`frontend/`](frontend) | Next.js 16 (App Router, TypeScript, Tailwind v4) · Vitest |

## Quick start

```bash
# 1. MongoDB (and optionally the API) via Docker
docker compose up -d mongo

# 2. Backend → http://localhost:8000/api/v1/health
cd backend && cp .env.example .env && cargo run

# 3. Frontend → http://localhost:3000
cd frontend && cp .env.example .env.local && npm install && npm run dev
```

## Backend layout

```text
backend/
├── Cargo.toml
├── .env                          # local settings (copy of .env.example, git-ignored)
├── migrations/                   # MongoDB index notes / one-off data scripts
├── tests/
│   ├── health_check.rs           # /health + 404 fallback
│   ├── watchlist_api.rs          # watchlist HTTP flows (in-memory repository)
│   ├── mongo_repository.rs       # #[ignore] integration tests against real MongoDB
│   └── common/                   # fakes + request helper
└── src/
    ├── main.rs                   # startup: env, tracing, Mongo, listener, graceful shutdown
    ├── lib.rs                    # module tree; re-exports create_app
    ├── config/settings.rs        # Settings from env (validated at startup)
    ├── api/                      # HTTP layer
    │   ├── routes.rs             # create_app(): routers, 404 fallback, layers
    │   ├── middleware/cors.rs
    │   ├── handlers/             # health_handler.rs, watchlist_handler.rs
    │   ├── dto.rs                # request/response shapes → domain inputs
    │   ├── extractors.rs         # JSON/query extractors with enveloped 422s
    │   └── state.rs              # AppState (dependency container)
    ├── application/
    │   ├── ports/                # WatchlistRepository, DatabaseHealth traits
    │   ├── services/             # WatchlistService (list/get/update/delete)
    │   └── use_cases/            # CreateWatchlist
    ├── domain/
    │   ├── entities/watchlist.rs
    │   ├── value_objects/        # WatchlistName, Symbol
    │   └── errors.rs             # DomainError
    ├── infrastructure/
    │   ├── database/mongo.rs     # client, indexes, health ping, driver-error mapping
    │   ├── repositories/         # MongoWatchlistRepository (implements the port)
    │   ├── cache/                # (empty, reserved)
    │   └── external/             # (empty, reserved)
    └── shared/
        ├── errors.rs             # AppError → HTTP status + envelope
        └── response.rs           # ApiResponse envelope, PageMeta, Pagination
```

Dependencies point inward: `api` → `application` → `domain`; `infrastructure` implements
`application::ports`; `domain` and `application` never import Axum or MongoDB.

All responses use one envelope: `{ "success", "data", "error", "meta" }`.

## Checks

```bash
cd backend && cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test
MONGODB_TEST_URL=mongodb://localhost:27017 cargo test -- --ignored   # needs Mongo
cd frontend && npm run test:coverage && npm run lint && npm run typecheck && npm run build
```
