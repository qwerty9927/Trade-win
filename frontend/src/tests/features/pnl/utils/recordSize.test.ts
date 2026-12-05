import { describe, expect, it } from "vitest";

import { exitLevelProblem, quantityFor } from "@/features/pnl/utils/recordSize";

describe("quantityFor", () => {
  it("uses the size as is in base units", () => {
    expect(quantityFor("base", 0.5, 60_000, 10)).toBe(0.5);
  });

  it("turns a USD margin into base units at the leverage", () => {
    // 100 USD margin × 10 ÷ 50,000 = 0.02 BTC
    expect(quantityFor("margin", 100, 50_000, 10)).toBeCloseTo(0.02);
  });

  it("returns null without a size or a price", () => {
    expect(quantityFor("base", null, 100, 10)).toBeNull();
    expect(quantityFor("margin", 100, null, 10)).toBeNull();
  });
});

describe("exitLevelProblem", () => {
  it("accepts none or both on the right sides", () => {
    expect(exitLevelProblem("BUY", 100, null, null)).toBeNull();
    expect(exitLevelProblem("BUY", 100, 110, 95)).toBeNull();
    expect(exitLevelProblem("SELL", 100, 90, 105)).toBeNull();
  });

  it("needs both levels", () => {
    expect(exitLevelProblem("BUY", 100, 110, null)).toBe("Set both take profit and stop loss, or neither.");
  });

  it("names the level on the wrong side", () => {
    expect(exitLevelProblem("BUY", 100, 90, 95)).toBe("Take profit must be above the price for a buy.");
    expect(exitLevelProblem("BUY", 100, 110, 100)).toBe("Stop loss must be below the price for a buy.");
    expect(exitLevelProblem("SELL", 100, 110, 105)).toBe("Take profit must be below the price for a sell.");
    expect(exitLevelProblem("SELL", 100, 90, 95)).toBe("Stop loss must be above the price for a sell.");
  });
});
