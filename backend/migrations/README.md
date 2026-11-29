# Migrations

MongoDB has no schema migrations. The collections and indexes this service needs are
applied, idempotently, at startup by `ensure_indexes` in
[`src/infrastructure/database/mongo.rs`](../src/infrastructure/database/mongo.rs):

| Collection | Index | Purpose |
|---|---|---|
| `watchlists` | `{ name: 1 }`, unique | Rejects duplicate watchlist names (HTTP 409) |

Put one-off data migrations here as numbered scripts (e.g. `0001_backfill_x.js` for
`mongosh`), and record each one in this table.
