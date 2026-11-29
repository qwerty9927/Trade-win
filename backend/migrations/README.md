# Migrations

MongoDB has no schema migrations. The collections and indexes this service needs are
applied, idempotently, at startup by `ensure_indexes` in
[`src/infrastructure/database/mongo.py`](../src/infrastructure/database/mongo.py):

| Collection | Index | Purpose |
|---|---|---|
| `watchlists` | `{ name: 1 }`, unique | Rejects duplicate watchlist names (HTTP 409) |
| `watchlists` | `{ created_at: -1, _id: -1 }` | Deterministic newest-first pagination |

Put one-off data migrations here as numbered scripts (e.g. `0001_backfill_x.js` for
`mongosh`), and record each one in this table.
