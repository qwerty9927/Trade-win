import { describe, expect, it } from "vitest";

import {
  breakEvenPrice,
  computeTradePnl,
  qtyForAmount,
} from "@/features/pnl/utils/tradePnl";

describe("computeTradePnl", () => {
  it("computes a long trade without fees", () => {
    const outcome = computeTradePnl({ side: "long", entry: 100, exit: 120, qty: 10, feeRatePct: 0 });

    expect(outcome).toEqual({
      ok: true,
      result: {
        notional: 1_000,
        gross: 200,
        fees: 0,
        net: 200,
        returnPct: 20,
        breakEven: 100,
      },
    });
  });

  it("computes a short trade that profits when the price falls", () => {
    const outcome = computeTradePnl({ side: "short", entry: 100, exit: 80, qty: 10, feeRatePct: 0 });

    expect(outcome.ok && outcome.result.net).toBeCloseTo(200);
    expect(outcome.ok && outcome.result.returnPct).toBeCloseTo(20);
  });

  it("charges the fee on both entry and exit notional", () => {
    const outcome = computeTradePnl({ side: "long", entry: 100, exit: 120, qty: 10, feeRatePct: 0.1 });
    if (!outcome.ok) throw new Error(outcome.error);

    expect(outcome.result.fees).toBeCloseTo(2.2);
    expect(outcome.result.net).toBeCloseTo(197.8);
    expect(outcome.result.returnPct).toBeCloseTo((197.8 / 1_001) * 100);
    expect(outcome.result.breakEven).toBeCloseTo(100.2002, 4);
  });

  it("reports a loss as a negative net", () => {
    const outcome = computeTradePnl({ side: "long", entry: 100, exit: 90, qty: 2, feeRatePct: 0 });

    expect(outcome.ok && outcome.result.net).toBeCloseTo(-20);
    expect(outcome.ok && outcome.result.returnPct).toBeCloseTo(-10);
  });

  it("rejects non-positive prices and size, and fee rates outside 0 to 100%", () => {
    const base = { side: "long", entry: 100, exit: 110, qty: 1, feeRatePct: 0 } as const;

    expect(computeTradePnl({ ...base, entry: 0 })).toEqual({ ok: false, error: "Entry must be above zero" });
    expect(computeTradePnl({ ...base, exit: -1 })).toEqual({ ok: false, error: "Exit must be above zero" });
    expect(computeTradePnl({ ...base, qty: 0 })).toEqual({ ok: false, error: "Size must be above zero" });
    expect(computeTradePnl({ ...base, feeRatePct: 100 })).toEqual({
      ok: false,
      error: "Fee must be from 0 to under 100%",
    });
    expect(computeTradePnl({ ...base, entry: Number.NaN })).toEqual({
      ok: false,
      error: "Entry must be above zero",
    });
  });
});

describe("breakEvenPrice", () => {
  it("moves above entry for a long and below for a short once fees apply", () => {
    expect(breakEvenPrice("long", 100, 0.1)).toBeCloseTo((100 * 1.001) / 0.999, 6);
    expect(breakEvenPrice("short", 100, 0.1)).toBeCloseTo((100 * 0.999) / 1.001, 6);
    expect(breakEvenPrice("long", 100, 0)).toBe(100);
  });
});

describe("qtyForAmount", () => {
  it("spends the amount on units plus the entry fee", () => {
    expect(qtyForAmount(1_000, 100, 0.1)).toBeCloseTo(1_000 / 100.1, 8);
    expect(qtyForAmount(1_000, 100, 0)).toBe(10);
  });

  it("returns null when the amount or entry can't buy anything", () => {
    expect(qtyForAmount(0, 100, 0)).toBeNull();
    expect(qtyForAmount(1_000, 0, 0)).toBeNull();
  });
});
