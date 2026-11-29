# TradingView Chart (BITSTAMP:BTCUSD): API & UI Discovery Report
*Generated: 2026-11-28 | Method: live browser inspection + 8 web sources | Confidence: High for observed traffic, Medium for third-party protocol docs*

## Executive Summary

- The target layout `https://www.tradingview.com/chart/5aYWDJjj/` returns **HTTP 403 / "Chart Not Found"**. The saved layout is private or deleted. Everything below was observed on the public equivalent, `https://www.tradingview.com/chart/?symbol=BITSTAMP%3ABTCUSD`.
- Market data does **not** arrive over REST. It arrives over **one multiplexed WebSocket**: `wss://data.tradingview.com/socket.io/websocket`. It uses a custom framing format, `~m~<len>~m~<json>`, and JSON-RPC-like messages `{"m": method, "p": [params]}`.
- REST is used only for **side data**: symbol metadata/fundamentals (`scanner.tradingview.com`), news, the economic calendar, study templates, broker lists, and telemetry.
- The UI is a **canvas-rendered chart engine**: 12 `<canvas>` elements, with DOM toolbars around it. A rich internal JS API is exposed at `window.TradingViewApi`. It matches the commercial **Advanced Charts / Trading Platform** widget API.
- **None of the internal endpoints are a public API.** TradingView's terms forbid automated data collection (scripts, bots, APIs). For your own product, use the official options in §5.

---

## 1. Real-time Data: WebSocket Protocol (observed)

**Endpoint**
```
wss://data.tradingview.com/socket.io/websocket?from=chart%2F&date=<build-date>&type=chart&auth=sessionid
```
- `prodata.tradingview.com` is the paid-tier equivalent (community-documented).
- `XHR GET https://data.tradingview.com/ping` serves as a liveness check.

**Framing:** every frame is `~m~<char-length>~m~<payload>`. Several frames can arrive in one WS message.
Heartbeats look like `~m~4~m~~h~5`. The client must echo them back or the server drops the connection ([tradingview-api-adapter typings](https://app.unpkg.com/tradingview-api-adapter@2.0.0/files/dist/internal.d.ts)).

### 1.1 Handshake (observed after `TradingViewApi.disconnect()/connect()`)
| # | Client → Server | Purpose |
|---|---|---|
| 1 | `set_auth_token ["<token>"]` | `unauthorized_user_token` for anonymous users, a JWT for logged-in users |
| 2 | `set_locale ["en","US"]` | |
| 3 | `quote_create_session ["qs_…"]` + `quote_set_fields [qs, ...fields]` | One per consumer (see 1.2) |
| 4 | `chart_create_session ["cs_…", ""]` | Container for series and studies |
| 5 | `switch_timezone [cs, "Etc/UTC"]` | |
| 6 | `resolve_symbol [cs, "sds_sym_N", "={\"adjustment\":\"splits\",\"currency-id\":\"USD\",\"symbol\":\"BITSTAMP:BTCUSD\"}"]` | Symbol is a `=`-prefixed JSON descriptor |
| 7 | `create_series [cs, "sds_5", "s1", "sds_sym_N", "1D", 300, ""]` | series id, turnaround id, symbol ref, **resolution**, **bar count**, range |
| 8 | `create_study [cs, "<id>", "st2", "sds_5", "Volume@tv-basicstudies-285", {length:20,...}]` | Built-in studies: Volume, Dividends, Splits, Earnings, BarSetContinuousRollDates |
| 9 | `request_more_tickmarks [cs, "sds_5", 10]` / `request_more_data` | Lazy-load history when the user scrolls left |

### 1.2 Quote sessions seen on this page
| Session id prefix | Consumer |
|---|---|
| `qs_multiplexer_full_*` | Main chart legend (bid/ask/last) |
| `qs_multiplexer_simple_*` | Header / symbol search |
| `qs_multiplexer_watchlist_*` | Right-panel watchlist (SPX, NDQ, AAPL, TSLA, GOLD, EURUSD, BTCUSD, …) |
| `qs_snapshoter_basic-symbol-quotes_*` | One-shot symbol info |
| `qs_snapshoter_crypto-asset_*` | Crypto details (website, explorer, contracts) |
| `qs_snapshoter_session-resolver_*` | Trading hours / holidays |

Other quote methods: `quote_add_symbols`, `quote_remove_symbols`, `quote_fast_symbols` (high-frequency priority set), `quote_hibernate_all`.

### 1.3 Symbol / interval change (observed)
- **Interval change** sends a single message: `modify_series [cs, "sds_1", "s2", "sds_sym_1", "60", ""]`.
- **Symbol change** sends `resolve_symbol` with a new `sds_sym_N`, then `modify_series` reusing the same series id. The quote sessions are re-pointed with add/remove.
- Turnaround ids (`s1`, `s2`, …) increase on every change. The client uses them to discard stale responses.

### 1.4 Server → Client messages (observed)
| Method | Payload |
|---|---|
| `symbol_resolved` | Full symbol info: `full_name`, `pro_name`, `currency_code`, `base_currency`, `provider_id:"bitstamp"`, `source2.url`, `rt_update_period:1`, `format`, `volume_type:"base"`, … |
| `series_loading` / `study_loading` | Ack with turnaround id |
| `timescale_update` | Bulk history: `{ "sds_5": { "s": [{ "i": idx, "v": [time, o, h, l, c, vol] }, …] } }` plus timescale `changes` |
| `du` (data update) | Live bar tick: `{"sds_5":{"s":[{"i":299,"v":[1795824000,59865.0,60199.94,58894.86,59317.55,400.16]}],"lbs":{"bar_close_time":1795910400}}}` |
| `qsd` (quote data) | Diff-only quote fields: `{"n":"BINANCE:BTCUSDT","s":"ok","v":{"lp":59371.03,"ch":-552.07,"lp_time":…,"volume":…}}` |
| `study_deleted`, `series_completed`, `critical_error`, `protocol_error` | Lifecycle / errors |

**Bar tuple:** `[unix_seconds, open, high, low, close, volume]`. Studies arrive in `du` keyed by study id, with `ns.d` carrying a JSON string. Server node names, such as `sin1-charts-free-3-study-*`, show a regional, tiered backend (a "free" pool here).

---

## 2. HTTP Endpoints (observed while the page loaded and the symbol changed)

| Host | Path | Purpose |
|---|---|---|
| `www.tradingview.com` | `/api/v1/study-templates`, `/api/v1/brokers/trading_panel`, `/api/v1/offers/`, `/market/shopconf/`, `POST /check_language/` | App config, user templates, broker list |
| `scanner.tradingview.com` | `/symbol?symbol=BITSTAMP:BTCUSD&fields=price_52_week_high,Perf.W,Recommend.All,market_cap_calc,24h_vol\|5,funding_rate,open_interest,…&no_404=true` | Per-symbol fundamentals / performance / technical rating (right "details" panel) |
| `scanner-backend.tradingview.com` | `/enum/ordered` | Screener enums |
| `news-mediator.tradingview.com` | `/public/news-flow/v2/news?filter=lang:en&filter=symbol:BITSTAMP:BTCUSD&client=chart` | Headlines |
| `economic-calendar.tradingview.com` | `/events?minImportance=1&from=…&to=…&currencies=USD` | Calendar markers |
| `symbol-search.tradingview.com` | `/symbol_search/v3/?text=…` | Symbol search. **Not verified:** a cross-origin fetch from the page was blocked |
| `static.tradingview.com` | ~247 hashed JS/CSS chunks (webpack, `webpackChunktradingview`) | App bundle |
| `chartevents-reuters.tradingview.com`, `options-charting.tradingview.com`, `www.tradingview-widget.com` | Exposed as globals `CHARTEVENTS_URL`, `OPTIONS_CHARTING_HOST`, `WIDGET_HOST` | Events, options, embeddable widgets |
| `telemetry.tradingview.com`, `snowplow-pixel.tradingview.com`, GA, DoubleClick | Analytics | |

---

## 3. UI Architecture (observed DOM)

```
┌ topleft 52x38 ┬──────────── top toolbar 1388x38 ─────────────────────────────┐
│               │ symbol · compare · interval(1D) · chart type(Candles) ·      │
│               │ indicators · alert · replay · undo/redo · layout · save ·    │
│               │ quick search · settings · fullscreen · snapshot · publish    │
├───────────────┼─────────────── center 1034x858 ─────────┬── right 346x858 ───┤
│ left 52x858   │  chart panes (canvas layers ×12):        │ widgetbar:         │
│ drawing tools │  main series + volume pane, price axis,  │  watchlist,        │
│ cursors,trend,│  time axis, legend (DOM overlay)         │  symbol details,   │
│ gann/fib,     │                                          │  alerts, object    │
│ patterns,     ├──────── bottom (collapsed) ──────────────┤  tree, screener,   │
│ measure,zoom, │  Pine editor / strategy tester / trading │  pine, calendar,   │
│ magnet,lock,  │  panel (layout__area--tradingpanel)      │  chats, help       │
│ hide, remove  │                                          │                    │
└───────────────┴──────────────────────────────────────────┴────────────────────┘
```
- Layout regions are `.layout__area--{top,topleft,left,center,right,bottom,tradingpanel,analysis,extratop}`.
- Controls are addressable by `data-name`, e.g. `linetool-group-trend-line`, `magnet-button`, `open-indicators-dialog`, `watchlists-button`, `header-toolbar-quick-search`.
- Rendering uses stacked canvases per pane: background, main, crosshair/top. The legend and toolbars are DOM.

### 3.1 Exposed JS API (`window.TradingViewApi`)
These are the same shapes as the **Advanced Charts widget API**, which is the documented, licensable form of this engine:
- **Widget level:** `activeChart()`, `chart(i)`, `setLayout`, `changeSymbol`, `getIntervals`, `getStudiesList`, `searchSymbols`, `saveChart`/`loadChart`, `takeScreenshot`, `subscribe`/`unsubscribe`, `watchlist()`, `news()`, `trading()`, `replayApi()`, `pineEditorApi()`, `connect`/`disconnect`.
- **Chart level** (`activeChart()`): `setSymbol`, `setResolution`, `setChartType`, `createStudy`, `createShape`/`createMultipointShape`, `createOrderLine`/`createPositionLine`/`createExecutionShape`, `getVisibleRange`/`setVisibleRange`, `exportData`, `onSymbolChanged`, `onIntervalChanged`, `onDataLoaded`, `crossHairMoved`.

---

## 4. Legal / ToS Constraints
- TradingView strictly prohibits automated data collection, including scripts, bots and APIs, and says its features are for manual use. Violating accounts get banned ([TradingView support](https://www.tradingview.com/support/solutions/43000674726-why-is-my-account-banned-due-to-suspicious-activity/), [Policies](https://in.tradingview.com/policies)).
- The terms also restrict using TradingView data (charts, alerts, webhooks) for automated trading decisions. Re-read the current "ownership and redistribution of data" section before building on it.
- Community libraries that wrap this WebSocket exist, e.g. [tradingview-ws](https://github.com/endenwer/tradingview-ws), [tradingview-rs](https://docs.rs/crate/tradingview-rs/0.2.0/source/src/live/websocket.rs) and [tv-scraper](https://smitkunpara.github.io/tv-scraper/streaming). They are unofficial, can break without notice, and carry ToS risk.

---

## 5. Official Paths (what to build on)

| Need | Official product | Data model |
|---|---|---|
| Free OSS candlestick chart in your own app | **Lightweight Charts™** (Apache-2.0, ~45 KB). v5: `createChart(el)` → `chart.addSeries(CandlestickSeries)` → `series.setData([...])` / `series.update(bar)` | You **push** data ([docs](https://tradingview.github.io/lightweight-charts/docs), [v4→v5](https://tradingview.github.io/lightweight-charts/docs/migrations/from-v4-to-v5)) |
| The full TradingView UI (toolbars, drawings, indicators) shown in §3 | **Advanced Charts / Trading Platform** (free with a license for companies, public projects only) | Library **pulls** via your **Datafeed API**: `onReady`, `searchSymbols`, `resolveSymbol`, `getBars`, `subscribeBars`, `unsubscribeBars` ([Datafeed API](https://in.tradingview.com/charting-library-docs/v27/connecting_data/Datafeed-API), [Streaming](https://cn.tradingview.com/charting-library-docs/latest/tutorials/implement_datafeed_tutorial/Streaming-Implementation), [comparison](https://in.tradingview.com/charting-library-docs/latest/product-comparison/)) |
| Signals out of TradingView | **Webhook alerts.** POST to your URL; JSON body sent as `application/json`; placeholders such as `{{ticker}}`, `{{close}}`, `{{strategy.position_size}}`; requires 2FA | ([Webhooks](https://www.tradingview.com/support/solutions/43000529348-how-to-configure-webhook-alerts/), [variables](https://www.tradingview.com/support/solutions/43000531021-how-to-use-a-variable-value-in-alert/)) |
| Trading on TradingView through your brokerage | **Broker Integration REST API.** You host `/accounts`, `/orders`, `/positions`, `/config`, streaming variants; Bearer auth; sandbox at beta-rest.xstaging.tv; partnership agreement required | ([Broker API docs](https://www.tradingview.com/broker-api-docs/), [spec](https://id.tradingview.com/broker-api-docs/rest-api-spec)) |
| BTC/USD market data itself | Neither chart library ships data. Use the exchange directly, e.g. **Bitstamp public WebSocket/REST**, which is the `provider_id` TradingView resolves for this symbol | — |

---

## Key Takeaways
1. **To replicate the experience in Trade-win:** use Lightweight Charts (quick, OSS) or apply for Advanced Charts (full UI). Implement the Datafeed contract `resolveSymbol` / `getBars` / `subscribeBars` over Bitstamp's own feed.
2. **Mirror TradingView's data design, not its endpoint.** It uses one multiplexed socket, separate quote and chart sessions, diff-only quote updates, `[t,o,h,l,c,v]` bar tuples, and incremental history paging. It is a proven design for your own backend.
3. **Use webhook alerts as the sanctioned bridge** from TradingView signals to your system. Do not use the private socket.

## Methodology
- Opened the target URL in an isolated browser. It returned 403, so I used the public chart for the same symbol.
- Hooked `WebSocket.prototype.send` / `message` in-page. I changed the interval 1D→60 and the symbol BTCUSD→ETHUSD, then **restored both to BTCUSD / 1D**. I forced a reconnect to capture the handshake.
- Enumerated `performance` resource entries and the DOM layout / `data-name` attributes.
- Auth tokens and session ids were redacted at capture time. No account data was read or recorded.
- Gaps: the initial server-hello frame was not captured because the hook was installed after page load. The symbol-search endpoint was not verified (CORS). The Bitstamp API was not researched in depth.

## Sources
1. [TradingView Advanced Charts: Product comparison](https://in.tradingview.com/charting-library-docs/latest/product-comparison/): pull vs push data model, licensing
2. [Datafeed API](https://in.tradingview.com/charting-library-docs/v27/connecting_data/Datafeed-API): methods the library calls
3. [Streaming Implementation tutorial](https://cn.tradingview.com/charting-library-docs/latest/tutorials/implement_datafeed_tutorial/Streaming-Implementation): `subscribeBars` over your own WS
4. [Lightweight Charts docs](https://tradingview.github.io/lightweight-charts/docs) / [v4→v5 migration](https://tradingview.github.io/lightweight-charts/docs/migrations/from-v4-to-v5): `addSeries(CandlestickSeries)`
5. [Broker Integration API](https://www.tradingview.com/broker-api-docs/) / [REST spec](https://id.tradingview.com/broker-api-docs/rest-api-spec): broker backend contract
6. [Webhook alerts](https://www.tradingview.com/support/solutions/43000529348-how-to-configure-webhook-alerts/) / [alert variables](https://www.tradingview.com/support/solutions/43000531021-how-to-use-a-variable-value-in-alert/): 2FA, JSON body, placeholders
7. [TradingView account bans / automation](https://www.tradingview.com/support/solutions/43000674726-why-is-my-account-banned-due-to-suspicious-activity/) and [Policies](https://in.tradingview.com/policies): ToS
8. Unofficial protocol references: [tradingview-api-adapter](https://app.unpkg.com/tradingview-api-adapter@2.0.0/files/dist/internal.d.ts), [tradingview-rs](https://docs.rs/crate/tradingview-rs/0.2.0/source/src/live/websocket.rs), [tradingview-ws](https://github.com/endenwer/tradingview-ws), [tv-scraper streaming](https://smitkunpara.github.io/tv-scraper/streaming). These corroborate the observed message names.
