# Coinbase Exchange Market Data: Integration Research for Trade-win
*Generated: 2026-11-29 | Method: official docs read in full + live API probes + 6 web sources | Confidence: High for API behaviour (verified live), Medium for legal interpretation*

## Executive Summary

- **Everything a live chart needs is public and needs no API key.**
  - REST: `https://api.exchange.coinbase.com` for products, trades and candles.
  - WebSocket: `wss://ws-feed.exchange.coinbase.com`, using the `matches`, `ticker` and `heartbeat` channels.
  - Verified live on 2026-11-29: the WebSocket works straight from a browser, and BTC-USD + ETH-USD produced about 7 trades per second.
- **Collecting data:**
  - The `/products/{id}/trades` endpoint the brief points to is for **backfill and gap repair**. It returns the newest trades first, up to 1,000 per page, with cursor pagination.
  - The WebSocket `matches` channel is the **live trade stream**.
  - Together they give a complete, de-duplicated trade history that every candle interval can be built from.
- **Coinbase has quirks to code around:**
  - Candles come back as `[time, low, high, open, close, volume]`, which is **not** OHLC order, and newest first.
  - Only 6 candle sizes exist: 1m, 5m, 15m, 1h, 6h, 1d.
  - A candle request is capped at 300 candles. Live, I saw 350 come back when no time range was given.
  - Trade `side` is the **maker's** side, so `sell` means an up-tick.
- **Legal blocker to settle first.** Coinbase's [Market Data Terms](https://www.coinbase.com/legal/market_data), updated August 7, 2026, license the data only for personal or research use.
  - They forbid building an app for end users other than you and your staff.
  - They forbid displaying charts or other derived works to third parties.
  - They forbid using the data to train AI or ML models.
  - Trade-win is fine as a **private, internal tool**. A public or multi-user product needs Coinbase's written consent or a licensed redistributor.

---

## 1. API surface (verified)

| Purpose | Endpoint | Notes (✔ = verified live) |
|---|---|---|
| Pair list | `GET /products` | ✔ 847 products: 499 `online`, 348 `delisted`. Online quote currencies: USD 399, EUR 32, GBP 20, USDT 18, BTC 14, USDC 5, INR 4, ETH 3, plus SGD/BRL/AUD/CAD. Filter `status=="online" && !trading_disabled`. Fields: `id` ("BTC-USD"), `base_currency`, `quote_currency`, `quote_increment` (price precision), `display_name`, `status`, `auction_mode` ([docs](https://docs.cdp.coinbase.com/api-reference/exchange-api/rest-api/products/get-all-known-trading-pairs)) |
| Trades (backfill) | `GET /products/{id}/trades?limit=1000&after=<id>` | ✔ Newest first. `{trade_id, side, size, price, time}` with prices and sizes as **strings**. Cursors are in **response headers** `CB-BEFORE` / `CB-AFTER` ([docs](https://docs.cdp.coinbase.com/api-reference/exchange-api/rest-api/products/get-product-trades)) |
| Candles (history) | `GET /products/{id}/candles?granularity=60&start=ISO&end=ISO` | ✔ `[time, low, high, open, close, volume]`, newest first. Granularity must be one of `60, 300, 900, 3600, 21600, 86400`; anything else gives ✔ `{"message":"Unsupported granularity"}`. Max 300 per ranged request. Buckets with no trades are **missing**, not zero ([docs](https://docs.cdp.coinbase.com/api-reference/exchange-api/rest-api/products/get-product-candles)) |
| 24h stats | `GET /products/{id}/stats` | ✔ `{open, high, low, last, volume, volume_30day}`: header strip "% change" |
| Ticker / book | `GET /products/{id}/ticker`, `/book` | Not needed for v1 |

**Pagination semantics** ([docs](https://docs.cdp.coinbase.com/exchange/rest-api/pagination)):
- `after=<CB-AFTER>` returns the **older** page.
- `before=<CB-BEFORE>` returns the **newer** page.
- `limit` maximum is 1000.
- Verified live: `after=1150722156` returned trades 1150722155 and 1150722154.

**Rate limits** ([REST](https://docs.cdp.coinbase.com/exchange/rest-api/rate-limits), [WS](https://docs.cdp.coinbase.com/exchange/websocket-feed/rate-limits)):
- Public REST allows **10 requests/s per IP, bursts up to 15**, enforced with a token bucket. Going over returns `429`.
- WebSocket allows 8 connections/s per IP (burst 20) and inbound messages at 10/s (burst 1000).
- There's a limit of **10 subscriptions per product per channel**.
- Many browser tabs each opening their own socket for the same pair can hit that subscription limit. That's one reason to fan out from the backend.

**Auth:** none is needed for public market data.
- A missing User-Agent was still accepted (✔ 200). Send a generic one anyway.
- Authenticated `ws-direct` exists but isn't needed ([overview](https://docs.cdp.coinbase.com/exchange/websocket-feed/overview)).

## 2. WebSocket feed (verified)

- Subscribe within **5 seconds** of connecting or the server disconnects you:
```json
{"type":"subscribe","product_ids":["BTC-USD","ETH-USD"],"channels":["matches","heartbeat","ticker"]}
```
- Observed in 8 seconds: `subscriptions`×1, `last_match`×2, `match`×59, `ticker`×61, `heartbeat`×12.

| Channel | Use in Trade-win | Message (✔ observed) |
|---|---|---|
| `matches` | **Source of truth for trades** → candle building + storage | `{"type":"match","trade_id":1150722290,"side":"buy","size":"0.00000004","price":"59162.9","product_id":"BTC-USD","sequence":140465205469,"time":"…Z"}`. The first message per product is `last_match` |
| `heartbeat` | Gap detection, once per second per product | `{"type":"heartbeat","last_trade_id":1150722291,"product_id":"BTC-USD","sequence":…,"time":…}` |
| `ticker` | Header price, bid/ask, 24h stats | `price, open_24h, high_24h, low_24h, volume_24h, best_bid, best_ask, trade_id, last_size` |
| `ticker_batch` | Cheap watchlist prices (every 5s) | Same shape as `ticker` |
| `status` | Product list changes (listings, halts) | Full products and currencies |
| `level2_batch` | Order book (later) | No auth; batched every 50ms |

**Reliability rules from the docs** ([channels](https://docs.cdp.coinbase.com/exchange/websocket-feed/channels), [best practices](https://docs.cdp.coinbase.com/exchange/websocket-feed/best-practices)):
- *Messages can be dropped* from `matches`. Track `trade_id` per product. If an incoming id or a heartbeat's `last_trade_id` jumps past the last stored id + 1, fetch the gap from REST `/trades` and page with `after` until it's closed.
- Sequence numbers are per product. A jump means a message was dropped, and a lower number means it arrived out of order.
- Keep the message handler fast (queue, then process) or the server disconnects you with `ErrSlowConsume`.
- Send `Sec-WebSocket-Extensions: permessage-deflate` to compress traffic.
- New message types may appear, so ignore unknown `type`s.

## 3. Recommended architecture for "live chart + collect data"

```
                 ┌──────────────── backend (FastAPI process or separate worker) ────────────────┐
Coinbase WS ───▶ │ Collector: 1 WS conn, subscribes {matches, heartbeat, ticker} for N products  │
 (ws-feed)       │   ├─ gap detector (trade_id / last_trade_id) ─▶ REST /trades backfill (≤10 rps) │
                 │   ├─ batch insert trades ─▶ Mongo time-series `trades`                         │
                 │   ├─ roll 1m candles ─▶ Mongo `candles` (upsert)                               │
                 │   └─ fan-out ─▶ in-process pub/sub ─▶ /ws/market (FastAPI WebSocket)           │
                 └───────────────────────────────────────────────────────────────────────────────┘
Next.js chart ◀── REST /api/v1/markets/{id}/candles (from Mongo, fall back to Coinbase candles)
              ◀── WS  /api/v1/ws/market?product=BTC-USD  (live trades/ticker from the collector)
```

**Why fan out from the backend, rather than each browser connecting to Coinbase:**
- One upstream subscription per product, however many tabs are open, which stays inside the 10-per-product limit.
- Trades are stored exactly once.
- The chart and the database see the same data.
- Swapping providers later (Bitstamp, Binance) changes only the collector.

### 3.1 Storage (MongoDB 8, already in docker-compose)

| Collection | Type | Shape | Notes |
|---|---|---|---|
| `trades` | **Time series**: `timeField:"time"`, `metaField:"product_id"`, `granularity:"seconds"` | `{time: Date, product_id, trade_id: long, price: Decimal128, size: Decimal128, side}` | The metaField should be a low-cardinality, rarely changing value such as the symbol ([best practices](https://www.mongodb.com/docs/v8.0/core/timeseries/timeseries-best-practices)). Time-series collections **don't support unique indexes or upserts** ([limitations](https://www.mongodb.com/docs/manual/core/timeseries/timeseries-limitations/)), so de-duplicate in the app with the cursor below. Optional TTL for retention |
| `collector_state` | Regular | `{_id: product_id, last_trade_id, updated_at}` | Lets the collector resume and backfill cleanly after a restart |
| `candles` | Regular, unique index `(product_id, interval, time)` | `{product_id, interval:"1m", time, open, high, low, close, volume, trade_count}` | Upserted by the collector. Larger intervals (3m, 4h, 1w, …) come from 1m via `$dateTrunc` aggregation, which removes Coinbase's 6-size limit |
| `products` | Regular | A cache of `GET /products` | Refresh hourly, or from the `status` channel |

- Store prices as `Decimal128`, or as strings converted at the edge. Coinbase sends strings precisely to avoid float rounding.
- For charting, convert to float only at the API boundary.

### 3.2 Backfill algorithm (trades)
1. Read `last_trade_id` from `collector_state`. If there's none, seed it from the first `match` or `last_match` message.
2. Start the WebSocket and buffer incoming matches.
3. Page REST `/trades` from the newest down, using `after=CB-AFTER`, until it reaches `trade_id <= last_trade_id`. Respect 10 requests/s with a token bucket.
4. Merge the REST trades with the buffered WebSocket trades, de-duplicate on `trade_id`, sort, and insert in batches. Then advance `last_trade_id`.
5. While running: whenever `match.trade_id > last+1` or `heartbeat.last_trade_id > last`, repeat step 3 for that gap.
6. For deep history, page `/trades` backwards to a cutoff date.
   - About 1,000 trades per request at 10 requests/s is roughly 36M trades per hour of crawling. That's an inference from the limits, not tested.
   - **Use `/candles` instead when only OHLC history is needed:** 300 candles per call, 6 calls give 1,800 one-minute candles.

## 4. Quirks checklist (bugs waiting to happen)

| # | Quirk | Handling |
|---|---|---|
| 1 | Candle tuple is `[t, LOW, HIGH, OPEN, CLOSE, vol]` | Map explicitly; unit-test with a real response captured as a test fixture |
| 2 | Candles and trades come newest first | Reverse before `series.setData` (Lightweight Charts needs ascending time) |
| 3 | Empty buckets are omitted | Don't assume contiguous candles; the chart handles gaps |
| 4 | 300-candle cap per ranged request; candles may start before `start` | Window the requests; de-duplicate on `time` |
| 5 | Only `60/300/900/3600/21600/86400` exist | Native intervals from Coinbase; others from stored 1m via aggregation |
| 6 | `side` = maker side (`sell` ⇒ up-tick) | Invert if showing buy/sell aggression |
| 7 | Numbers are strings | Parse with Decimal; never `float()` before storage |
| 8 | Product id format is `BTC-USD`, while Bitstamp uses `btcusd` and the watchlist schema uses `BITSTAMP:BTCUSD` | Normalise to `COINBASE:BTC-USD` in the API; the watchlist regex already allows `:` and `-` |
| 9 | Delisted products are still listed (348) | Filter `status=="online"` |
| 10 | Subscribe within 5s; silent drops possible | Subscribe on open; heartbeat watchdog (no heartbeat for 5s → reconnect with backoff and jitter) |

## 5. Legal / Terms (read before building)

From the [Coinbase Market Data Terms of Use](https://www.coinbase.com/legal/market_data), last updated August 7, 2026. Paraphrased; read the original:
- The license is personal, non-transferable and revocable. Use is limited to "personal or research purposes".
- You may not build an app for end users other than yourself or your entity's officers and employees.
- Without written consent, you may not redistribute or **display** Market Data or Derived Works (explicitly including **charts** and analytics) to third parties outside your organisation.
- You may not use it to create indexes, benchmarks or fair-value prices, or to value financial products.
- You may not use it to **train, fine-tune, validate or benchmark AI/ML models** or other automated systems.
- Commercial redistribution goes through Coinbase's [authorised redistribution partners](https://www.coinbase.com/institutional/market-data).

**What this means for Trade-win:**
- Collecting and charting for your own trading research is fine.
- Shipping Trade-win to outside users, publishing charts, or using the stored trades for ML features or models would breach these terms.
- If any of that is on the roadmap, plan for a licensed feed, or check each exchange's terms (Bitstamp, Binance and others each have their own).
- This is a reading of the terms, not legal advice.

## 6. Fit with the existing Trade-win plan

The earlier Bitstamp chart plan keeps its shape. Coinbase becomes the first implementation of the same provider interface:
- `MarketDataProvider` gets `list_markets`, `get_candles`, `get_trades_page(after)` and `stream(products)`.
- New: a **collector** background task started in the FastAPI startup hook (or a separate `collector` service in docker-compose), with the repository pattern for `trades`, `candles` and `collector_state`.
- New: a backend **WebSocket endpoint** that fans out live trades. The browser connects to Trade-win instead of Coinbase. This needs a CORS/WS origin check and a public `NEXT_PUBLIC_WS_URL` (or a Next proxy).
- Intervals: native 1m/5m/15m/1h/6h/1d from Coinbase on day one; any interval from stored 1m once enough has been collected.

## Key Takeaways
1. Use **WebSocket `matches` + `heartbeat` as the live source** and **REST `/trades` only to fill gaps and backfill**. That's the pattern Coinbase itself recommends for dropped messages.
2. Store raw trades in a **Mongo time-series collection** and roll them into 1m candles. Every other interval and indicator can be derived from those, which removes Coinbase's 6-interval and 300-candle limits.
3. Run **one backend collector and fan out** to browsers. It respects rate and subscription limits and makes "collect data" and "live chart" the same pipeline.
4. **Confirm the use case against the Market Data Terms** before going multi-user or doing ML.

## Methodology
- Read in full on docs.cdp.coinbase.com: Get product trades, Get product candles, Get all known trading pairs, Pagination, REST rate limits, WebSocket overview, channels, rate limits and best practices. Also the Coinbase Market Data Terms and the MongoDB time-series limitations page.
- Probed live: `/products`, `/products/BTC-USD/trades` (with headers and an `after` cursor), `/candles` (valid and invalid granularity), `/stats`. Opened an 8-second WebSocket session on matches, heartbeat and ticker. No credentials were used.
- Gaps:
  - The Advanced Trade API (`api.coinbase.com/api/v3/brokerage/market/...`) was not evaluated.
  - Deep-backfill throughput is estimated, not measured.
  - The legal reading is mine, not advice.

## Sources
1. [Get product trades](https://docs.cdp.coinbase.com/api-reference/exchange-api/rest-api/products/get-product-trades): endpoint, fields, maker-side semantics
2. [Get product candles](https://docs.cdp.coinbase.com/api-reference/exchange-api/rest-api/products/get-product-candles): tuple order, granularities, 300 cap, gaps
3. [Get all known trading pairs](https://docs.cdp.coinbase.com/api-reference/exchange-api/rest-api/products/get-all-known-trading-pairs): product fields and status flags
4. [Exchange REST pagination](https://docs.cdp.coinbase.com/exchange/rest-api/pagination): CB-BEFORE/CB-AFTER semantics
5. [REST rate limits](https://docs.cdp.coinbase.com/exchange/rest-api/rate-limits): 10 rps / burst 15, token bucket
6. [WebSocket overview](https://docs.cdp.coinbase.com/exchange/websocket-feed/overview): endpoints, 5s subscribe rule, sequence numbers
7. [WebSocket channels](https://docs.cdp.coinbase.com/exchange/websocket-feed/channels): matches, heartbeat, ticker, level2_batch; dropped-message guidance
8. [WebSocket rate limits](https://docs.cdp.coinbase.com/exchange/websocket-feed/rate-limits): 10 subscriptions per product per channel
9. [WebSocket best practices](https://docs.cdp.coinbase.com/exchange/websocket-feed/best-practices): slow-consumer errors, compression
10. [Coinbase Market Data Terms of Use](https://www.coinbase.com/legal/market_data): licence scope and restrictions
11. [Coinbase institutional market data](https://www.coinbase.com/institutional/market-data): redistribution partners
12. [MongoDB time-series best practices](https://www.mongodb.com/docs/v8.0/core/timeseries/timeseries-best-practices) and [limitations](https://www.mongodb.com/docs/manual/core/timeseries/timeseries-limitations/): metaField choice; no unique indexes or upserts
