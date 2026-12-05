import { describe, expect, it } from "vitest";

import { computeFuturesPnl, liquidationPrice, qtyForMargin } from "@/features/pnl/utils/futuresPnl";

const LONG_BTC = {
  side: "long",
  entry: 50_000,
  exit: 55_000,
  qty: 1,
  leverage: 10,
  feeRatePct: 0,
  maintenanceRatePct: 0.4,
  fundingRatePct: 0,
} as const;

const SHORT_BTC_COSTED = { ...LONG_BTC, side: "short", feeRatePct: 0.05, fundingRatePct: 0.03 } as const;

describe("computeFuturesPnl", () => {
  it("returns margin, P&L, ROE on margin and the isolated liquidation price for a long", () => {
    const outcome = computeFuturesPnl(LONG_BTC);
    if (!outcome.ok) throw new Error(outcome.error);

    expect(outcome.result).toMatchObject({
      notional: 50_000,
      initialMargin: 5_000,
      gross: 5_000,
      fees: 0,
      funding: 0,
      net: 5_000,
      roePct: 100,
      liquidatedBeforeExit: false,
    });
    // Worked example in binance-futures.md §5: (5,000 − 50,000) / (0.004 − 1).
    expect(outcome.result.liquidation).toBeCloseTo(45_180.72, 2);
  });

  it("charges fees on both sides and credits funding to a short when the rate is positive", () => {
    const outcome = computeFuturesPnl({ ...SHORT_BTC_COSTED, exit: 52_000 });
    if (!outcome.ok) throw new Error(outcome.error);

    expect(outcome.result.gross).toBeCloseTo(-2_000);
    expect(outcome.result.fees).toBeCloseTo(51);
    expect(outcome.result.funding).toBeCloseTo(-15);
    expect(outcome.result.net).toBeCloseTo(-2_036);
    expect(outcome.result.roePct).toBeCloseTo(-40.72);
    expect(outcome.result.liquidatedBeforeExit).toBe(false);
  });

  it("loses only the isolated margin, plus the entry fee and funding, when the exit is past liquidation", () => {
    const outcome = computeFuturesPnl({ ...SHORT_BTC_COSTED, exit: 56_000 });
    if (!outcome.ok) throw new Error(outcome.error);

    expect(outcome.result.liquidation).toBeCloseTo(54_780.88, 2);
    expect(outcome.result.liquidatedBeforeExit).toBe(true);
    expect(outcome.result.gross).toBeCloseTo(-5_000);
    expect(outcome.result.fees).toBeCloseTo(25);
    expect(outcome.result.net).toBeCloseTo(-5_010);
    expect(outcome.result.roePct).toBeCloseTo(-100.2);
  });

  it("moves break-even by the fee on both sides and by the funding paid or received", () => {
    const costed = { ...LONG_BTC, feeRatePct: 0.05, fundingRatePct: 0.03 };
    const long = computeFuturesPnl(costed);
    const short = computeFuturesPnl({ ...costed, side: "short" });

    expect(long.ok && long.result.breakEven).toBeCloseTo(50_065.03, 2);
    expect(short.ok && short.result.breakEven).toBeCloseTo(49_965.02, 2);
  });

  it("has no liquidation price for an unleveraged long", () => {
    const outcome = computeFuturesPnl({ ...LONG_BTC, leverage: 1 });

    expect(outcome.ok && outcome.result.liquidation).toBeNull();
    expect(outcome.ok && outcome.result.liquidatedBeforeExit).toBe(false);
  });

  it("rejects leverage outside 1–125× and a maintenance rate at or above the initial margin rate", () => {
    expect(computeFuturesPnl({ ...LONG_BTC, leverage: 0.5 })).toEqual({
      ok: false,
      error: "Leverage must be from 1 to 125×",
    });
    expect(computeFuturesPnl({ ...LONG_BTC, leverage: 126 })).toEqual({
      ok: false,
      error: "Leverage must be from 1 to 125×",
    });
    // 10× means a 10% initial margin rate.
    expect(computeFuturesPnl({ ...LONG_BTC, maintenanceRatePct: 10 })).toEqual({
      ok: false,
      error: "Maintenance rate must be below 10% (100% ÷ leverage)",
    });
    expect(computeFuturesPnl({ ...LONG_BTC, maintenanceRatePct: -1 })).toEqual({
      ok: false,
      error: "Maintenance rate must be below 10% (100% ÷ leverage)",
    });
  });

  it("rejects the same bad prices, size, fee and funding as the spot calculator", () => {
    expect(computeFuturesPnl({ ...LONG_BTC, entry: 0 })).toEqual({ ok: false, error: "Entry must be above zero" });
    expect(computeFuturesPnl({ ...LONG_BTC, qty: Number.NaN })).toEqual({
      ok: false,
      error: "Size must be above zero",
    });
    expect(computeFuturesPnl({ ...LONG_BTC, fundingRatePct: Number.POSITIVE_INFINITY })).toEqual({
      ok: false,
      error: "Funding must be a number",
    });
  });
});

describe("liquidationPrice (short)", () => {
  it("puts an isolated short's liquidation above entry", () => {
    // (5,000 + 50,000) / (0.004 + 1), the short form of the worked example in binance-futures.md §5.
    const price = liquidationPrice({
      side: "short",
      qty: 1,
      entry: 50_000,
      walletBalance: 5_000,
      maintenanceRatePct: 0.4,
      maintenanceAmount: 0,
    });

    expect(price).toBeCloseTo(54_780.88, 2);
  });
});

describe("liquidationPrice", () => {
  it("matches Binance's one-way ETHUSDT cross-margin example", () => {
    // Binance FAQ: WB 1,535,443.01, TMM1 71,200.81144, UPNL1 −56,354.57 → balance for this position.
    const balance = 1_535_443.01 - 71_200.81144 - 56_354.57;

    const price = liquidationPrice({
      side: "long",
      qty: 3_683.979,
      entry: 1_456.84,
      walletBalance: balance,
      maintenanceRatePct: 10,
      maintenanceAmount: 135_365,
    });

    expect(price).toBeCloseTo(1_153.26, 2);
  });

  it("matches Binance's one-way BTCUSDT cross-margin example", () => {
    // Binance FAQ: same WB, TMM1 356,512.508 (the ETH position), UPNL1 −448,192.89.
    const balance = 1_535_443.01 - 356_512.508 - 448_192.89;

    const price = liquidationPrice({
      side: "long",
      qty: 109.488,
      entry: 32_481.98,
      walletBalance: balance,
      maintenanceRatePct: 2.5,
      maintenanceAmount: 16_300,
    });

    expect(price).toBeCloseTo(26_316.89, 2);
  });
});

describe("qtyForMargin", () => {
  it("sizes the position as margin × leverage at the entry price", () => {
    expect(qtyForMargin(5_000, 50_000, 10)).toBe(1);
  });

  it("returns null when the margin, entry or leverage can't size a position", () => {
    expect(qtyForMargin(0, 50_000, 10)).toBeNull();
    expect(qtyForMargin(5_000, 0, 10)).toBeNull();
    expect(qtyForMargin(5_000, 50_000, 0)).toBeNull();
  });
});
