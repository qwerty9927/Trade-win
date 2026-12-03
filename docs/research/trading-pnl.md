# Trading profit and loss: Research Report
*Generated: 2026-12-03 | Sources: 14 | Confidence: Medium-High (formulas high, Coinbase fee treatment medium)*

Scope: two related features for Trade-win: P&L on the chart's Long/Short Position drawings, and a trade journal that computes realized and unrealized P&L from your own fills. This report is about how to compute these numbers in software. It is not tax or investment advice.

## Executive Summary

The existing Long/Short Position tool can't show real risk or P&L today. It has only two anchors, and `computePositionMetrics` derives the stop as half the target distance. As a result, **R:R is always 2.00**, and there is no quantity, account size or fee.

The industry-standard position tool (TradingView) takes three price levels (entry, target, stop) plus account size, risk, leverage and lot size. It sizes the position with `Qty = min(QtyRisk, QtyLvg)`, then shows P&L, R:R, percent and ticks for each level.

For a trade journal, the two common cost-basis methods are average cost and FIFO. They give the same total P&L but split it differently between realized and unrealized. Exchanges disagree on fees: Kraken leaves fees out of cost basis and books them as realized P&L, while Coinbase's consumer app folds them into average cost. So fee handling must be an explicit, documented choice.

Coinbase's Advanced Trade fills endpoint returns `price`, `size` and `commission` as strings. Those strings map directly onto the backend's existing `Decimal` value objects.

## 1. What Trade-win has today

- `frontend/src/features/drawings/utils/geometry.ts`, `computePositionMetrics(isShort, entry, secondPrice)`:
  - `target = entry ± diff`
  - `stop = entry ∓ diff * 0.5`
  - So `rrRatio = diff / (0.5 * diff) = 2` for every drawing. Only `rewardPct` and `riskPct` vary.
- `render/positions.ts` draws a green (reward) box and a red (risk) box, with a badge `Long R:R 2.00 (x%)`.
- Prices are stored as decimal strings (`anchors[].price: "60123.45"`, and Decimal128 in Mongo). That's a good base for exact maths, but the tool converts them with `Number(...)`.

**Inference:** the position tool needs a third anchor (the stop) plus a small set of position properties before any P&L figure on it means anything.

## 2. Position tool P&L (on the chart)

TradingView's documented model ([TradingView help](https://www.tradingview.com/support/solutions/43000475660)):

| Input | Notes |
|---|---|
| Entry, target (TP), stop (SL) | three price levels |
| Account size | in the quote currency |
| Risk | an absolute amount or % of account. `RiskSize = Risk` or `Risk/100 × AccountSize` |
| Leverage, lot size, qty precision | for spot crypto: leverage 1, lot size 1, precision = the product's base increment |

The formulas below are for a long position. For a short, swap `Entry - Stop` for `Stop - Entry`, and `TP - Entry` for `Entry - TP`.

```
QtyRisk = RiskSize / ((Entry - Stop) × PointValue) / LotSize
QtyLvg  = AccountSize × Leverage / (Entry × PointValue) / LotSize
Qty     = min(QtyRisk, QtyLvg)
R:R     = (TP - Entry) / (Entry - Stop)
Balance at TP   = AccountSize + (TP - Entry) × Qty × PointValue × LotSize
Balance at stop = AccountSize - (Entry - Stop) × Qty × PointValue × LotSize
TP %  = (TP - Entry) / Entry × 100      (stop % uses the same pattern)
```

- **Open P&L:** while neither level has been hit, open P&L is the last close minus the entry. Once TP or SL is reached, the position shows closed P&L at that level ([TradingView help](https://www.tradingview.com/support/solutions/43000475660)). The page doesn't say whether a hit is checked against bar highs/lows or closes, or what happens when both levels fall inside the same bar. Trade-win would have to decide that itself.
- **The min() matters:** users report quantities that look larger than their balance should allow when only the risk-based quantity is applied ([TradingView idea](https://www.tradingview.com/chart/BTCUSD/0CRpHEGd-LONG-SHORT-POSITION-TOOL-An-In-Depth-Look-at-Using-This-Tool/)). The `min()` with the leverage cap is what prevents that.
- **Same formula elsewhere:** independent sources state the same fixed-fractional sizing rule. For example, Britannica: $50,000 × 1% = $500 at risk; a $50 entry with a $45 stop gives 100 units ([Britannica Money](https://www.britannica.com/money/calculating-position-size); [LuxAlgo](https://www.luxalgo.com/library/concept/fixed-fractional.md); [Binance Square](https://www.binance.com/ru-UA/square/post/43022)).
- **Fees and slippage:** they aren't modeled in TradingView's tool or in community calculators, so a real loss can exceed the planned risk ([TradingView script](https://in.tradingview.com/script/eTTo78N3/)). One source adds expected fees and slippage to the per-unit risk ([decodethefuture](https://decodethefuture.org/en/position-sizing-risk-per-trade/)).
  - **Inference for Trade-win:** add an optional taker fee rate (Coinbase spot fees are a percentage of notional). Show net P&L as `gross − fee × (entry notional + exit notional)`.

## 3. Trade journal P&L (realized and unrealized)

**The core identity:** every sale realizes `proceeds − basis of units sold`. The cost-basis method only decides *which* units count as sold, when holdings were bought at different prices ([CoinLedger](https://coinledger.io/blog/cryptocurrency-tax-calculations-fifo-and-lifo-costing-methods-explained); [Ledger Academy](https://www.ledger.com/academy/crypto-tax-accounting-methods-fifo-lifo-hifo-explained); [Koinly](https://koinly.io/de/blog/calculate-cost-basis-crypto-bitcoin/)).

### Average cost (Kraken Pro's display model)

From [Kraken support](https://support.kraken.com/articles/portfolio-performance-on-kraken-pro), updated Jan 2026:

```
avg_price      = Σ(qty_i × price_i) / Σ qty_i            # over buys; a sell doesn't change it
cost_basis     = avg_price × balance
realized_pnl  += (sell_price − avg_price) × qty_sold
unrealized_pnl = market_price × balance − cost_basis
unrealized_pct = unrealized_pnl / cost_basis
```

- **Fees:** Kraken excludes them from the average price and books them straight into realized P&L.
- **Deposits:** valued at the market price at the time of the deposit.

### Coinbase's consumer convention differs

[Coinbase help](https://help.coinbase.com/en/coinbase/trading-and-funding/sending-or-receiving-cryptocurrency/my-investment-performance) defines average cost as the acquisition price *plus* fees, and counts fees in "Net Invested". It also states that its performance view is not a tax tool.

A third-party bug report claims that Coinbase **Advanced** buy fees are *not* in its cost basis. This is a single unverified source ([CoinTracker feedback](https://feedback.cointracker.io/bugs/p/coinbase-advanced-trade-buy-fees-not-included-in-cost-basis)).

### FIFO

- Each buy is a lot `(qty, unit_cost, time)`. A sell consumes the oldest lots first.
- When prices rise, FIFO reports larger realized gains than average cost.
- Rules differ by country: US taxpayers generally can't use average cost for crypto, Canada uses an adjusted cost base (an average), and Germany prefers FIFO ([Koinly](https://koinly.io/de/blog/calculate-cost-basis-crypto-bitcoin/); [TokenTax](https://tokentax.co/blog/crypto-accounting-methods)).

**Inference:** store lots, and compute average cost as a view over them. Then both methods cost almost nothing extra, and switching methods never needs a data migration.

### Getting fills from Coinbase

`GET /api/v3/brokerage/orders/historical/fills` needs the `view` permission and pages with a cursor ([Coinbase CDP docs](https://docs.cdp.coinbase.com/api-reference/advanced-trade-api/rest-api/orders/list-fills)).

- **Useful fields:** `trade_id`, `order_id`, `trade_time`, `product_id`, `side`, `price`, `size`, `commission`, `liquidity_indicator` (maker/taker), `size_in_quote` and `trade_type`. `price`, `size` and `commission` are strings.
- **`trade_type`:** can be `FILL`, `REVERSAL`, `CORRECTION` or `SYNTHETIC`. A correct import must apply reversals and corrections, not just append fills.
- **`size_in_quote`:** whether the *order* was placed in quote currency. Check the units before computing quantity.
- **Duplicates:** use `trade_id` as the key so re-imports don't create duplicates.

## 4. Number precision

Binary floats give `0.3 − 0.1 = 0.19999999999999998`. Use decimal libraries, and construct values from strings, never from JS numbers ([big.js](https://www.npmjs.com/package/big.js); [decimal.js article](https://spin.atomicobject.com/javascript-math-precision-decimals/)). The backend already uses Python `Decimal` and Mongo Decimal128.

**Inference:**
- Do the real P&L work (journal, lot matching) in the backend `domain` layer with `Decimal`.
- On the chart, the position-tool preview can stay in JS numbers, because it's display-only and rounded. If quantities and fees are shown to many decimal places, switch to big.js (it's small).

## Key Takeaways

1. **Fix the position tool first.** Add a third anchor for the stop, and add position properties (account size, risk as an amount or %, optional fee rate, quantity precision). Today's R:R is a constant 2.00. Implement `Qty = min(QtyRisk, QtyLvg)` and show P&L, R:R, % and the balance at TP and at stop. Add tests for long and short. This is all frontend work, plus storing the new properties on the drawing.
2. **Decide hit detection explicitly.** Choose bar high/low versus close, and what happens when TP and SL fall in the same bar (for example, assume the stop was hit first, as a conservative choice). The TradingView docs don't say.
3. **Build the journal on lots, not on a running average.** Store fills keyed by `trade_id`, derive FIFO and average cost from the lots, and make the fee treatment a stated setting (fees in basis like Coinbase consumer, or fees as realized P&L like Kraken).
4. **Keep it as a new backend resource** that follows the `watchlist` pattern (`trades` / `fills` with a `PnlService` in `application`). Coinbase fill import is a separate infrastructure adapter. Reading account fills needs an API key with `view` permission. That fits this project's personal-use scope, but the key needs secret handling (env var, never in the repo).
5. **Show "not tax advice" in the UI** wherever realized P&L is displayed. Exchange and tax conventions differ by country and by platform.

## Sources
1. [TradingView: How to use Long and Short Position drawing tools](https://www.tradingview.com/support/solutions/43000475660) — inputs, qty/R:R/balance formulas, open vs closed P&L (read in full)
2. [TradingView idea: Long Short Position Tool in depth](https://www.tradingview.com/chart/BTCUSD/0CRpHEGd-LONG-SHORT-POSITION-TOOL-An-In-Depth-Look-at-Using-This-Tool/) — user confusion over qty vs balance
3. [TradingView script: Position Size Calculator](https://in.tradingview.com/script/eTTo78N3/) — community formula; fees and slippage not modeled
4. [Britannica Money: Calculating position size](https://www.britannica.com/money/calculating-position-size) — worked fixed-fractional example
5. [LuxAlgo: Fixed Fractional](https://www.luxalgo.com/library/concept/fixed-fractional.md) — fixed fractional vs fixed lot
6. [Binance Square: position sizing](https://www.binance.com/ru-UA/square/post/43022) — percentage-stop variant
7. [decodethefuture: position sizing risk per trade](https://decodethefuture.org/en/position-sizing-risk-per-trade/) — adds fees and slippage to per-unit risk
8. [Kraken: Portfolio performance on Kraken Pro](https://support.kraken.com/articles/portfolio-performance-on-kraken-pro) — average price, cost basis, realized and unrealized P&L, fee treatment (read in full)
9. [Coinbase: My investment performance](https://help.coinbase.com/en/coinbase/trading-and-funding/sending-or-receiving-cryptocurrency/my-investment-performance) — average cost includes fees; not a tax tool
10. [CoinTracker feedback: Advanced buy fees not in cost basis](https://feedback.cointracker.io/bugs/p/coinbase-advanced-trade-buy-fees-not-included-in-cost-basis) — unverified user report
11. [CoinLedger: FIFO and LIFO explained](https://coinledger.io/blog/cryptocurrency-tax-calculations-fifo-and-lifo-costing-methods-explained) — gain = proceeds − basis; method choice
12. [Koinly: calculate cost basis](https://koinly.io/de/blog/calculate-cost-basis-crypto-bitcoin/) and [TokenTax: crypto accounting methods](https://tokentax.co/blog/crypto-accounting-methods) — average cost formula; rules by jurisdiction
13. [Coinbase CDP: List Fills](https://docs.cdp.coinbase.com/api-reference/advanced-trade-api/rest-api/orders/list-fills) — fill fields, string decimals, `trade_type`, cursor paging (read in full)
14. [big.js on npm](https://www.npmjs.com/package/big.js) and [Atomic Object: decimal.js](https://spin.atomicobject.com/javascript-math-precision-decimals/) — float error; construct decimals from strings

## Methodology
Ran 6 web searches and read 3 primary sources in full (TradingView help, Kraken support, Coinbase List Fills), plus Trade-win's own `computePositionMetrics` and position renderer.

Sub-questions:
1. How do charting platforms compute position-tool size and P&L?
2. What is the standard position-sizing formula?
3. How are realized and unrealized P&L computed, and how do FIFO and average cost differ?
4. How do exchanges treat fees?
5. Which Coinbase fill data is available for import?
6. How should precision be handled?

**Gaps:**
- Coinbase Advanced's own P&L methodology wasn't found.
- How TradingView decides that TP or SL was hit (bar high/low vs close, both in one bar) isn't documented.
- No source checked contained instructions aimed at an AI agent.
