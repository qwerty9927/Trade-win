# Trade-win

Rust backend (`backend/`, Axum + MongoDB) + Next.js frontend (`frontend/`). See README.md.

## Commands
- Backend (run in `backend/`): `cargo run` · `cargo test` · `cargo fmt` · `cargo clippy --all-targets -- -D warnings`
- Mongo integration tests: `MONGODB_TEST_URL=mongodb://localhost:27017 cargo test -- --ignored`
- Frontend (run in `frontend/`): `npm run dev` · `npm run test` · `npm run lint` · `npm run typecheck` · `npm run build`
- MongoDB: `docker compose up -d mongo`

## Conventions
- Backend layering (clean architecture): `api` (handlers, dto, routes) → `application` (services, use_cases, ports) → `domain` (entities, value_objects, errors). `infrastructure` implements `application::ports`. `domain`/`application` must not import axum or mongodb. New resources follow `watchlist`.
- DTOs (`api/dto.rs`) validate into domain inputs via `TryFrom`, using value objects in `domain/value_objects`. Business errors are `DomainError`; `shared::errors::AppError` wraps them plus storage errors (driver conversions live in `infrastructure`).
- Responses use `ApiResponse` (`src/shared/response.rs`); handlers return `Result<_, AppError>`. Use `AppJson` / `AppQuery` extractors (`api/extractors.rs`) so rejections are enveloped.
- New single-operation workflows go in `application/use_cases/` (see `CreateWatchlist`) and get a field on `AppState`.
- No `unwrap()` outside tests. Database errors are logged and returned as a generic 503.
- Tests build the router with `tests/common` in-memory fakes; never hit Mongo outside `#[ignore]` tests.
- Frontend: Next.js 16 with `cacheComponents` on. Read `frontend/AGENTS.md` and `node_modules/next/dist/docs/` before changing Next APIs. Wrap uncached fetches in `<Suspense>`.
- The backend URL for the frontend is the server-only `API_URL` (`src/lib/config.ts`). The API contract is unchanged from the original FastAPI version.
