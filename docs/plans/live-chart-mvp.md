# MVP Plan: Live Coinbase Chart + Trade Collection

**Size tier:** large (new external dependencies, new public API and WebSocket contract, a background worker)
**Branch:** `feat/live-chart-coinbase`
**Research:** [coinbase-exchange-integration.md](../research/coinbase-exchange-integration.md)
**Scope:** personal/internal use only (Coinbase Market Data Terms)

## Locked decisions
- Data source: the public Coinbase Exchange API, through a `MarketDataProvider` port (exchanges are swappable).
- Pair ids: Coinbase `BASE-QUOTE` (e.g. `BTC-USD`). Intervals: `1m 5m 15m 1h 6h 1d`.
- Prices are `rust_decimal::Decimal` in the domain, `Decimal128` in Mongo, and strings in JSON.
- The browser gets REST through Next route handlers (`API_URL` stays server-only) and live data from the backend WebSocket at `NEXT_PUBLIC_WS_URL`.
- Exactly one collector runs (`COLLECTOR_ENABLED=true` on one instance).
- Backend layers per CLAUDE.md: `api` → `application` → `domain`; `infrastructure` implements the ports.

## Vertical slices (in build order)

Each slice runs end to end, is test-first, and gets its own `feat:` commit.

### Slice 1: History chart (plan phases 1 + 4, without live data)
Goal: `/chart?symbol=BTC-USD&interval=1h` renders real candles, and any of the online Coinbase pairs can be chosen.
- [ ] domain: `ProductId`, `Interval` value objects; `Market`, `Candle` entities
- [ ] shared: `AppError::Upstream` → 502 "Market data provider unavailable"
- [ ] application: `MarketDataProvider` port; `MarketService` (cached pair list, 404 for unknown pairs); `GetCandles` use case
- [ ] infrastructure/external/coinbase: REST client (reqwest/rustls, timeout, governor 10 rps, User-Agent) + wire parsing (`[t,low,high,open,close,v]` → ascending OHLC; online pairs only)
- [ ] api: `GET /markets?quote=&q=`, `GET /markets/{product_id}/candles?interval=&end=`
- [ ] config: `COINBASE_REST_URL`, `COINBASE_WS_URL`, `MARKET_DATA_TIMEOUT_MS`, `MARKETS_CACHE_TTL_SECS`
- [ ] tests: value objects, wire fixtures, wiremock client tests, `tests/market_api.rs` with a fake provider
- [ ] frontend: `lightweight-charts`, route handlers, `lib/market/{intervals,params}`, `PriceChart`, `SymbolPicker`, `IntervalSelector`, `ChartHeader`, `ChartView`, `app/chart/page.tsx`, home-page link

### Slice 2: Live candles (plan phase 3 + live part of phase 4)
Goal: the open chart's last candle updates in real time.
- [ ] domain: `Trade`, `Ticker`; `CandleBuilder::apply` (pure)
- [ ] application: `MarketFeed` port (`FeedEvent`); `LiveMarketHub` (broadcast per pair, counts viewers)
- [ ] infrastructure: `CoinbaseFeed` (tokio-tungstenite, subscribe within 5s, backoff + jitter reconnect, heartbeat watchdog, bounded queue)
- [ ] api: `GET /ws/markets/{product_id}` (Origin check, ticker snapshot, then trade/ticker messages)
- [ ] tests: `CandleBuilder`, hub with a fake feed, `tests/live_ws.rs` (real socket on `127.0.0.1:0`)
- [ ] frontend: `NEXT_PUBLIC_WS_URL`, `lib/market/{applyTrade,liveSocket}` + tests, live wiring in `ChartView`

### Slice 3: Trade collection (plan phase 2)
Goal: every trade for watchlist pairs and viewed pairs is stored with no gaps; 1m candles are built.
- [ ] schema: `trades` time-series, `candles` unique `(product_id, interval, time)`, `collector_state`; update `migrations/README.md`
- [ ] domain: `GapDetector` (pure)
- [ ] application: `TradeRepository`, `CandleRepository`, `CollectorStateRepository` ports; `IngestTrades`, `BackfillTrades` use cases; `Collector` service (re-reads watchlists every 60s, `CancellationToken`)
- [ ] infrastructure: Mongo repositories (`Decimal` ↔ `Decimal128` helper with a round-trip test)
- [ ] main: start the collector behind `COLLECTOR_ENABLED`
- [ ] tests: `GapDetector`, collector with fakes (duplicates, gap → backfill, resume), `#[ignore]` Mongo tests

### Slice 4: Verification (plan phase 5)
- [ ] `cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test`
- [ ] `MONGODB_TEST_URL=… cargo test -- --ignored`
- [ ] `npm run test:coverage && npm run lint && npm run typecheck && npm run build`
- [ ] Browser check: switch pairs and intervals, live candle moves, reconnect after a backend restart, stored trade ids have no gaps

## Process per slice
TDD (red → green → refactor) → `code-reviewer` + `security-reviewer` (external API, user input, DB writes, WebSocket origin) → fix CRITICAL/HIGH → **Gate 2** (diff summary + commit message) → commit.
