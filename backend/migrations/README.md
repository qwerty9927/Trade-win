# Migrations

MongoDB has no automatic schema migrations, and the backend does **not** create indexes in
application code. Provision the required indexes out-of-band (for example via `mongosh`)
before running the service against a fresh database:

| Collection | Index | Purpose |
|---|---|---|
| `watchlists` | `{ name: 1 }`, unique | Rejects duplicate watchlist names (HTTP 409) |
| `watchlists` | `{ created_at: -1, _id: -1 }` | Deterministic newest-first pagination |
| `candles` | `{ product_id: 1, interval: 1, time: 1 }`, unique | One stored candle per pair, interval and bucket; re-syncs replace it |
| `collector_state` | `_id` = product id (default index) | Last stored minute per pair, so the collector resumes after downtime |
| `drawings` | `{ product_id: 1, created_at: -1, _id: -1 }` | Lists a pair's drawings newest first |
| `fills` | `_id` = trade id (default unique index) | One fill per `trade_id`, so re-recording or re-importing a fill adds no duplicate |
| `fills` | `{ product_id: 1, trade_time: 1, _id: 1 }` | Replays a pair's fills oldest first for P&L; newest-first pages per pair |
| `fills` | `{ trade_time: -1, _id: -1 }` | Newest-first pages across all pairs |
| `futures_fills` | `_id` = trade id (default unique index) | One futures fill per `trade_id` |
| `futures_fills` | `{ product_id: 1, trade_time: 1, _id: 1 }` | Replays a pair's futures fills oldest first for the net position |
| `futures_fills` | `{ trade_time: -1, _id: -1 }` | Newest-first pages across all pairs |

```js
db.watchlists.createIndex({ name: 1 }, { unique: true });
db.watchlists.createIndex({ created_at: -1, _id: -1 });
db.candles.createIndex({ product_id: 1, interval: 1, time: 1 }, { unique: true });
db.drawings.createIndex({ product_id: 1, created_at: -1, _id: -1 });
db.fills.createIndex({ product_id: 1, trade_time: 1, _id: 1 });
db.fills.createIndex({ trade_time: -1, _id: -1 });
db.futures_fills.createIndex({ product_id: 1, trade_time: 1, _id: 1 });
db.futures_fills.createIndex({ trade_time: -1, _id: -1 });
```

Document shapes:

- `candles`: `{ product_id: "BTC-USD", interval: "1m", time: Date (bucket start, UTC), open, high, low, close, volume: Decimal128, updated_at: Date }`
- `collector_state`: `{ _id: "BTC-USD", synced_through: Date, updated_at: Date }`
- `fills`: `{ _id: "<trade_id>", product_id: "BTC-USD", side: "BUY"|"SELL", price, size, commission: Decimal128, trade_time: Date (UTC, ms), trade_type: "FILL"|"REVERSAL"|"CORRECTION", original_trade_id: string|null, created_at: Date }`
- `futures_fills`: the `fills` shape plus `leverage: int` (1-125), `take_profit`, `stop_loss`: Decimal128|null (both or neither) and `show_on_chart: bool`; documents without the last three read as no exit levels, shown

Put one-off data migrations here as numbered scripts (e.g. `0001_backfill_x.js` for
`mongosh`), and record each one in this table.

| Script | What it does | Run |
|---|---|---|
| `0001_round_futures_fill_sizes.py` | Truncates `futures_fills.size` to 8 decimals (the precision the record form saves); originals go to `futures_fills_size_backup_0001`, `--rollback` restores them | `PYTHONPATH=src uv run python migrations/0001_round_futures_fill_sizes.py [--apply\|--rollback]` (dry run without a flag) |
