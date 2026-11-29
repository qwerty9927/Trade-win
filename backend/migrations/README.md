# Migrations

MongoDB has no schema migrations. The collections and indexes this service needs are
applied, idempotently, at startup by `ensure_indexes` in
[`src/infrastructure/database/mongo.py`](../src/infrastructure/database/mongo.py):

| Collection | Index | Purpose |
|---|---|---|
| `watchlists` | `{ name: 1 }`, unique | Rejects duplicate watchlist names (HTTP 409) |
| `watchlists` | `{ created_at: -1, _id: -1 }` | Deterministic newest-first pagination |
| `candles` | `{ product_id: 1, interval: 1, time: 1 }`, unique | One stored candle per pair, interval and bucket; re-syncs replace it |
| `collector_state` | `_id` = product id (default index) | Last stored minute per pair, so the collector resumes after downtime |

Document shapes:

- `candles`: `{ product_id: "BTC-USD", interval: "1m", time: Date (bucket start, UTC), open, high, low, close, volume: Decimal128, updated_at: Date }`
- `collector_state`: `{ _id: "BTC-USD", synced_through: Date, updated_at: Date }`

Put one-off data migrations here as numbered scripts (e.g. `0001_backfill_x.js` for
`mongosh`), and record each one in this table.
