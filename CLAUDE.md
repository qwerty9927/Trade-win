# Trade-win

Python backend (`backend/`, FastAPI + Pydantic + PyMongo) + Next.js frontend (`frontend/`). See README.md.

## Commands
- Backend (run in `backend/`): `uv run tradewin-backend` · `uv run uvicorn main:app --reload` · `.venv/bin/pytest` · `.venv/bin/ruff check src tests` · `.venv/bin/ruff format --check src tests` · `.venv/bin/mypy src tests`
- Mongo integration tests: `MONGODB_TEST_URL=mongodb://localhost:27017 .venv/bin/pytest -m integration`
- Frontend (run in `frontend/`): `pnpm dev` · `pnpm test` · `pnpm lint` · `pnpm typecheck` · `pnpm build`
- MongoDB: `docker compose up -d mongo`

## Conventions
- Backend layering (clean architecture): `api` (handlers, dto, routes) → `application` (services, use_cases, ports) → `domain` (entities, value_objects, errors). `infrastructure` implements `application.ports`. `domain`/`application` must not import `fastapi` or `pymongo`. New resources follow `watchlist`.
- DTOs (`api/dto/`) validate into domain inputs using value objects in `domain/value_objects`. Business errors are `DomainError` subclasses (`NotFoundError`, `ConflictError`, `ValidationError`); infrastructure raises `DatabaseError` / `UpstreamError` (`shared/errors.py`).
- Responses use `ApiResponse` (`src/shared/response.py`); errors and FastAPI/Pydantic rejections are mapped in `api/error_response.py` so every non-204 error is enveloped.
- New single-operation workflows go in `application/use_cases/` (see `CreateWatchlist`) and get a field on `AppState` plus a `Depends` provider in `api/state.py`.
- Database errors are logged and returned as a generic 503; upstream market data errors are logged and returned as a generic 502.
- Tests build the app with `tests/conftest.py` in-memory fakes (`httpx.ASGITransport` / `httpx.MockTransport`); never hit Mongo outside `@pytest.mark.integration` tests.
- Frontend: Next.js 16 with `cacheComponents` on. Read `frontend/AGENTS.md` and `node_modules/next/dist/docs/` before changing Next APIs. Wrap uncached fetches in `<Suspense>`.
- The backend URL for the frontend is the server-only `API_URL` (`src/config/env.ts`). The API contract is unchanged across backend implementations.
- Frontend layout is feature-based: `src/features/<feature>/` (`chart`, `drawings`, `markets`) holds components, hooks, services, utils and types. Inside a feature use deep `@/` imports. `app/` and other features import only from the feature's `index.ts` (client-safe) or `server.ts` (server-only code such as `loadMarkets`). Shared code (`components/`, `hooks/`, `lib/`, `types/`, `config/`) never imports from `features/`.
- Custom React hooks (`use*`) live in a `hooks/` folder: `src/hooks/` when shared, `src/features/<feature>/hooks/` otherwise. Name files after their responsibility (`toolCatalog.ts`, `liveFeed.ts`, `backendClient.ts`), not a generic word.
- Frontend tests live in `src/tests/`, mirroring the source path (`src/lib/api/backendClient.ts` → `src/tests/lib/api/backendClient.test.ts`). Vitest only collects `src/tests/**/*.test.ts`.

## Git & Commit Rules

- Create a dedicated branch for new features or fixes instead of committing directly to `main`.
- Use Conventional Commits matching repo history (`type(scope): subject`, imperative mood, no trailing period), e.g., `feat(backend): ...`, `feat(frontend): ...`, `fix(frontend): ...`, `chore(frontend): ...`.
- Always separate `backend/` and `frontend/` changes into distinct commits; keep tooling/dependency/docs changes in their own commits separate from feature or fix code.
- Run relevant backend (`ruff check`, `ruff format --check`, `mypy`, `pytest`) and frontend (`pnpm test`, `pnpm lint`, `pnpm typecheck`, `pnpm build`) checks before committing.

## Python File Structure & Coding Order

### File Structure
1. Module docstring (optional)
2. Imports (standard → third-party → application)
3. Constants / type aliases (if needed)
4. Classes
5. Functions

### Class & Function Order
1. Class attributes (if needed)
2. `__init__()` / constructor
3. Public methods
4. Private methods (`_method`)
5. Special methods (`__repr__`, etc.) when appropriate

For standalone functions:
1. Public functions
2. Private helper functions

### Control-Flow Blank Line Style
- Add a blank line before control-flow and resource-management statements (`if`, `elif`, `else`, `for`, `while`, `match`, `try`, `except`, `finally`, `with`) when they separate a logical step from the preceding code.
- Do not add blank lines between consecutive nested control statements that belong to the same logical block.
- Keep statements inside the same logical block together without unnecessary blank lines.

### Layer Responsibilities
- `api/`: Routes, controllers, request/response schemas
- `application/`: Services, use cases, ports (Protocols / ABCs)
- `domain/`: Entities, value objects, business rules, domain errors
- `infrastructure/`: Database, repositories, external clients, port implementations
- `config/`: Environment configuration and settings
- `shared/`: Common errors, utilities, base types

### Architecture Rules
- API → Application → Domain
- Infrastructure implements Application ports
- Domain must not depend on API or Infrastructure
- Application depends on abstractions, not implementations
- Use dependency injection through constructors or FastAPI `Depends`
- Use type hints for function parameters and return values
- Use Pydantic for request validation and configuration
- Keep `main.py` small; initialize the application in `main.py` or a bootstrap module

### Naming
- Files, modules, functions, variables: `snake_case`
- Classes, exceptions: `PascalCase`
- Constants: `UPPER_SNAKE_CASE`
- Private methods / attributes: `_snake_case`

### General Guidelines
- One primary class per file when the class has meaningful responsibility
- Avoid nested functions and unnecessary inner classes
- Use classes for stateful behavior; functions for stateless logic
- Keep related code together
- Prefer simple abstractions; avoid unnecessary layers
