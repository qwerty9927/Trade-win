# How Binance calculates futures: Research Report
*Generated: 2026-12-05 | Sources: 9 (7 Binance primary pages read in full) | Confidence: High for formulas, Medium for fee details*

Scope: the formulas Binance uses for USDⓈ-M (linear, USDT/USDC-margined) and COIN-M (inverse, coin-margined) futures. They cover margin, PnL, ROI, the cost to open, liquidation, mark price and funding. This report describes how to compute these numbers in software, for example to extend Trade-win's P&L calculator. It is not investment advice. Companion to [trading-pnl.md](trading-pnl.md).

## Executive Summary

Binance futures rest on three prices:

- **Last Price** — the contract's last trade.
- **Price Index** — a weighted average of spot prices across exchanges.
- **Mark Price** — a manipulation-resistant fair price, `Median(Price 1, Price 2, Last Price)`.

Unrealized PnL, margin ratio and liquidation use the **Mark Price**. Realized PnL uses the actual fill (Last) price.

- **Linear (USDⓈ-M) PnL** is `size × direction × (exit − entry)`.
- **Inverse (COIN-M) PnL** is `contracts × multiplier × direction × (1/entry − 1/exit)`, paid in the coin.
- **Maintenance margin** is tiered: `notional × MMR − maintenance amount (cum)`.
- **Liquidation** happens when the margin ratio (maintenance margin ÷ margin balance) reaches 100%.
- **Funding** is paid between longs and shorts every 8h by default (shorter on some contracts). The rate is the average premium plus a clamped interest term, divided by `8/N` since 2025-09-18.

Binance publishes the liquidation-price formula only as an image. The formula below was verified by reproducing both of Binance's own worked examples to the cent.

## 1. Prices: Last, Index, Mark

**Price Index.** A weighted average of the spot price on several exchanges (Binance, Coinbase, Kraken, OKX, Bybit and others; the list changes). Two safeguards apply:

- Any one source more than 3% from the median is capped at 0.97–1.03× the median. For BTC/ETH/SOL/XRP/BNB the cap is 1%.
- A source that has not updated for 5 minutes gets weight 0.

Source: [Binance: Mark Price and Price Index](https://www.binance.com/en/support/faq/360033525071).

**Mark Price (perpetuals):**
```
Mark Price = Median(Price 1, Price 2, Last Price)
Price 1    = Price Index × (1 + Last Funding Rate × (Hours Until Next Funding / Funding Interval Hours))
Price 2    = Price Index + MA30s
MA30s      = Σ[(Bid1ᵢ + Ask1ᵢ)/2 − PriceIndexᵢ] / 30       # 30 one-second samples
```
- Since 2025-09-18 this moving average uses 30 seconds instead of 1 minute ([Binance announcement](https://www.binance.com/en-AE/support/announcement/detail/c00588a7e8504b3eb28d02a2da00530b)).
- For crypto perpetuals, the mark price is capped at ±40% of the index.
- **Delivery (quarterly) contracts:** Mark Price = Index + MA30s. In the final 30 minutes it becomes the average of the index over that window.

**Which price is used where** ([Binance: PnL for futures](https://www.binance.com/en/support/faq/3a55a23768cb416fb404f06ffedde4b2)):

| Use | Price |
|---|---|
| Unrealized PnL, ROI on the Positions tab (default) | Mark Price (can be switched to Last in the UI) |
| Realized PnL | Fill / Last Price |
| Margin ratio and liquidation trigger | Mark Price |
| Funding amount (notional) | Mark Price |

## 2. USDⓈ-M (linear) formulas

`direction` = +1 for long, −1 for short. `IMR = 1 / leverage`. `size` is in the base asset (for example BTC).

```
Notional          = size × Mark Price
Initial Margin    = size × Entry Price × IMR                         # calculator
Unrealized PnL    = size × direction × (Mark Price − Entry Price)
Realized PnL      = size × direction × (Exit Price − Entry Price)
ROI% (Positions)  = Unrealized PnL / (size × Mark Price × IMR)       # note: Mark in the denominator
ROI% (calculator) = PnL / Initial Margin = direction × (Exit/Entry − 1) / IMR
Target price      = Entry × (1 + ROI/leverage)   long
                  = Entry × (1 − ROI/leverage)   short
```
Sources: [Binance: PnL for futures](https://www.binance.com/en/support/faq/3a55a23768cb416fb404f06ffedde4b2) and [Binance: Futures Calculator](https://www.binance.com/en/support/faq/360036498511).

- **Sign error on Binance's page:** the calculator page prints the USDⓈ-M ROI as `Side × (1 − Settlement/Entry) / IMR`, which has the wrong sign. The version above follows from Binance's own PnL and initial-margin definitions, and it matches the page's target-price formula.
- **Realized ROI including costs:** Binance gives `(realizedPnL + commission + fundingFee + insuranceClearFee) / (entryPrice × openedVolume / leverage)`. The page doesn't state the fee signs. Treat each cost term as a negative number.
- **Example:** long 1 BTC from 50,000 to 55,000 gives `+5,000 USDT`. Short 1 BTC from 50,000 to 45,000 gives `(45,000 − 50,000) × −1 = +5,000 USDT`.

## 3. COIN-M (inverse) formulas

Each contract has a fixed USD face value, the *contract multiplier*: 100 USD for BTCUSD and 10 USD for most others. Margin and PnL are in the coin.

```
Initial Margin  = contracts × multiplier × IMR / Entry Price            # in coin
Unrealized PnL  = contracts × multiplier × direction × (1/Entry − 1/Mark)
Realized PnL    = contracts × multiplier × direction × (1/Entry − 1/Exit)
ROI%            = PnL / Initial Margin = direction × (1 − Entry/Exit) / IMR
Target price    = direction × Entry / (direction − ROI × IMR)
```
Source: [Binance: Futures Calculator](https://www.binance.com/en/support/faq/360036498511).

- **Example:** long 100 BTCUSD contracts (100 × $100 = $10,000) from 50,000 to 55,000 gives `(1/50,000 − 1/55,000) × 10,000 = 0.0182 BTC` ([Binance: PnL for futures](https://www.binance.com/en/support/faq/3a55a23768cb416fb404f06ffedde4b2)).
- **Asymmetry:** inverse PnL is not symmetric. A long's coin profit shrinks as price rises, because each coin is worth more USD.

## 4. Cost to open an order (USDⓈ-M)

Binance reserves more than `notional / leverage` when the order price is worse than the mark price. Source: [Binance: Cost required to open a position](https://www.binance.com/en/support/faq/87fa7ee33b574f7084d42bd2ce2e463b).

```
Cost           = Initial Margin + Open Loss
Assuming price = Long limit:  Order Price
                 Short limit: max(Last × 1.0015, Mark, Order Price)
                 Market (both sides): Last × 1.0015
Initial Margin = Assuming Price × Quantity / Leverage
Open Loss      = Quantity × |min(0, direction × (Mark − Order Price))|
```
- **Example (page):** short 1 BTC at 20×, order 9,253.30, mark 9,259.84, last 9,258.99.
  - Assuming price = 9,272.88, so IM = 463.64.
  - Open loss = 6.54.
  - Cost ≈ 470.18.
- **Inconsistent market-order example:** the page's own Step 4 figures don't match its Step 2. Use the formulas, not the page's totals.

## 5. Maintenance margin, margin ratio and liquidation

**Tiered maintenance margin.** Each symbol has notional brackets. A bigger bracket has a lower max leverage, a higher MMR and a higher maintenance amount (`cum`).
```
Maintenance Margin = Notional × MMR(bracket) − cum(bracket)
Margin Balance     = Wallet Balance + Unrealized PnL
Margin Ratio       = Maintenance Margin / Margin Balance        # liquidated at 100%
```
- **Example (page):** 10 BTC at mark 26,000 is a notional of 260,000 (bracket MMR 1%, cum 1,300). Maintenance margin = 2,600 − 1,300 = **1,300 USDT**.
- The `cum` amount makes the maintenance margin continuous across bracket edges: `cum_n = cum_{n−1} + bracketFloor_n × (MMR_n − MMR_{n−1})`. *This is an inference from the example values. It wasn't stated in the text read.*
- Live brackets come from the API: `GET /fapi/v1/leverageBracket` (signed). Sources: [Liquidation protocols](https://www.binance.com/en/support/faq/360033525271) and [Liquidation price FAQ](https://www.binance.com/en/support/faq/b3c689c1f50a44cabb3a84e663b81d93).

**Liquidation price (USDⓈ-M).** Binance's page shows this formula only as an image. The text form below was **verified against both of the page's worked examples**: ETHUSDT gives 1153.26 and BTCUSDT gives 26,316.89, both exact.

```
        WB − TMM₁ + UPNL₁ + cumB + cumL + cumS
          − Side₁BOTH × Pos₁BOTH × EP₁BOTH − Pos₁LONG × EP₁LONG + Pos₁SHORT × EP₁SHORT
LP = ───────────────────────────────────────────────────────────────────────────────
        Pos₁BOTH × MMR_B + Pos₁LONG × MMR_L + Pos₁SHORT × MMR_S
          − Side₁BOTH × Pos₁BOTH − Pos₁LONG + Pos₁SHORT
```
- `WB`: cross wallet balance, or the isolated wallet balance (the position's margin).
- `TMM₁`, `UPNL₁`: maintenance margin and unrealized PnL of *all other* positions. Both are 0 in isolated mode.
- `BOTH`: one-way mode. `LONG` / `SHORT`: hedge mode. Position sizes are absolute values.

**Isolated, one-way simplification:**
```
LP = (WB + cum − side × size × EP) / (size × MMR − side × size)
```
- **Example (computed here):** isolated long 1 BTC at 50,000, 10×, so WB = 5,000. With MMR 0.4% and cum 0: `LP = (5,000 − 50,000) / (0.004 − 1) ≈ 45,180.7`.
- **Iteration:** MMR and `cum` depend on the notional at the liquidation price, so a correct calculator iterates. Compute LP, look up the bracket for `size × LP`, and recompute until the bracket stops changing. *This is an inference.*

**What happens at liquidation** ([Liquidation protocols](https://www.binance.com/en/support/faq/360033525271)):

1. **Smart liquidation** first sends IOC orders to cut the position.
2. If that's not enough, the remainder becomes a bankrupt position. It is taken over by the **Insurance Fund** at the bankruptcy price, and a **liquidation clearance fee** (rate × notional; rates on the trading-parameters page) is charged.
3. If the fund can't cover the loss, **Auto-Deleveraging (ADL)** closes profitable opposing positions.

## 6. Funding (perpetuals)

Source: [Binance: Funding rates](https://www.binance.com/en/support/faq/360033525031) and the [2025-09-18 announcement](https://www.binance.com/en-AE/support/announcement/detail/c00588a7e8504b3eb28d02a2da00530b).

```
Funding Amount = Mark Price × size × Funding Rate      # positive rate: longs pay shorts
Premium Index P = [max(0, ImpactBid − Index) − max(0, Index − ImpactAsk)] / Index
Impact Margin Notional = 200 USDT / initial margin rate at max leverage
Avg P  = Σ(i × Pᵢ) / Σi           # time-weighted, sampled every 5 s (5,760 points per 8 h)
       = simple mean               # for 1 h intervals
F      = [Avg P + clamp(I − Avg P, −0.05%, +0.05%)] / (8 / N)      # N = interval in hours
I      = 0.01% per 8 h (0.03%/day) by default; 0% for e.g. ETHBTC
Capped = clamp(F, −0.75 × MMR, +0.75 × MMR)   # for majors; ±2% for others
```
- **Who pays:** funding is exchanged directly between traders, and Binance takes no fee. Only positions open at the funding timestamp pay or receive. The default times are 00:00, 08:00 and 16:00 UTC.
- **Dynamic intervals:** since 2025-05-02, a contract whose rate hits the cap or floor switches to 1 h funding. Since 2026-01-02, it reverts to 4 h after 16 calm cycles (|rate| ≤ 0.025%).
- **Example (page):** Avg P = 0.0429% gives F = 0.0429% + clamp(0.01% − 0.0429%) = 0.0429% − 0.0329% = **0.0100%**.

## 7. Trading fees

Fees are charged on notional, `fee = notional × rate`, with different maker and taker rates by VIP tier. The pages read here do not list the rates; they are on Binance's fee-structure page, which wasn't fetched. A round trip therefore costs about `(entry notional + exit notional) × rate`. That is the same model trading-pnl.md recommends for the spot position tool.

## Key Takeaways

1. **For a Trade-win futures calculator**, the inputs are side, entry, exit/mark, size, leverage, margin mode, plus MMR/cum from a bracket table. Implement the linear and inverse PnL/ROI/IM formulas in sections 2–3. Use the verified liquidation formula in section 5, with bracket iteration.
2. **Use mark price for anything risk-related** (unrealized PnL, liquidation, funding) and the fill price for realized PnL. Trade-win only has Coinbase spot data, so it can't reproduce Binance's mark price exactly. Use the chart's last price and label the result an *estimate* (Binance's own calculator does the same).
3. **Watch the published typos.** The USDⓈ-M ROI sign on the calculator page and the market-order cost example are both wrong. Test against the worked examples quoted here, not the pages' prose.
4. **Include funding and fees in net PnL** for perpetuals. Over days, funding (for example 0.01% × 3/day ≈ 11%/yr of notional) can exceed trading fees.
5. **Decimal maths:** these are financial figures. Follow the trading-pnl.md guidance (`Decimal` in the backend; big.js on the frontend if precise values are shown).

## Sources
1. [Binance: How to Calculate Liquidation Price of USDⓈ-M Futures](https://www.binance.com/en/support/faq/b3c689c1f50a44cabb3a84e663b81d93) — variable list, maintenance margin example, two worked LP examples (formula is image-only; verified by reproduction)
2. [Binance: Liquidation Protocols](https://www.binance.com/en/support/faq/360033525271) — margin ratio, liquidation process, insurance fund, ADL
3. [Binance: Cost Required to Open a Position](https://www.binance.com/en/support/faq/87fa7ee33b574f7084d42bd2ce2e463b) — assuming price, open loss, cost
4. [Binance: How to Calculate PnL for Futures Contracts](https://www.binance.com/en/support/faq/3a55a23768cb416fb404f06ffedde4b2) — linear and inverse PnL, ROI, mark vs last
5. [Binance: How to Use the Futures Calculator](https://www.binance.com/en/support/faq/360036498511) — IM, PnL, ROI, target price
6. [Binance: Introduction to Funding Rates](https://www.binance.com/en/support/faq/360033525031) — premium index, impact price, clamp, cap/floor, intervals
7. [Binance: Funding Rate Formula and Mark Price Update (2025-09-18)](https://www.binance.com/en-AE/support/announcement/detail/c00588a7e8504b3eb28d02a2da00530b) — `/(8/N)` term, 30-second MA
8. [Binance: Mark Price and Price Index](https://www.binance.com/en/support/faq/360033525071) — mark price median, index composition, deviation caps
9. [highfestiva: Binance liquidation price gist](https://gist.github.com/highfestiva/b71e76f51eed84d56c1be8ebbcc286b5) — community transcription of the LP formula (surfaced by search, not read; the formula here was checked independently)

## Methodology
Ran 3 web searches and read 7 Binance primary pages in full. The liquidation formula was checked numerically against Binance's two worked examples.

Sub-questions:
1. Which prices does Binance use, and how is the mark price built?
2. What are the PnL, ROI and margin formulas for linear and inverse contracts?
3. How are the cost to open, maintenance margin and liquidation price computed?
4. How is funding computed, and what changed recently?

**Gaps:**
- Exact fee rates and liquidation clearance fee rates weren't fetched.
- Bracket tables vary by symbol and need the API.
- COIN-M liquidation price wasn't covered.
- Portfolio-margin / multi-asset mode is out of scope.
- No source contained instructions aimed at an AI agent.
