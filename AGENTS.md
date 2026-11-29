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

## Rust File Structure & Coding Order

### File Structure
1. Module documentation (optional)
2. Imports (`use`)
3. Constants / type aliases (if needed)
4. Structs / Enums
5. Trait definitions (if needed)
6. Inherent `impl` block
7. Trait `impl` blocks
8. Free functions (if needed)

### Struct & Impl Order
1. Fields
2. Constructor (`new`, `from`)
3. Public methods
4. Private methods
5. Trait implementations

### Layer Responsibilities
- `api/`: Routes, handlers, request/response DTOs
- `application/`: Services, use cases, ports (traits)
- `domain/`: Entities, value objects, business rules, domain errors
- `infrastructure/`: Database, repositories, external clients, port implementations
- `config/`: Environment configuration
- `shared/`: Common errors and utilities

### Architecture Rules
- API → Application → Domain
- Infrastructure implements Application ports
- Domain must not depend on API or Infrastructure
- Application depends on abstractions, not implementations
- Use constructor injection for dependencies
- Use `Result<T, E>` for error handling
- Use `async fn` for asynchronous operations
- Keep `main.rs` small; initialize the application in `lib.rs` or a bootstrap module

### Naming
- Files, modules, functions, variables: `snake_case`
- Structs, enums, traits: `PascalCase`
- Constants: `SCREAMING_SNAKE_CASE`

### General Guidelines
- Don't create a struct for every file
- Use structs for state, traits for contracts, free functions for stateless logic
- Keep related code together
- Prefer simple abstractions; avoid unnecessary layers
