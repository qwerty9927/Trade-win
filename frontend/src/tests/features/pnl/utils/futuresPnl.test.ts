import { describe, expect, it } from "vitest";

import { directionOf, liquidationPrice, qtyForMargin } from "@/features/pnl/utils/futuresPnl";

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

describe("directionOf", () => {
  it("is +1 for a long and −1 for a short", () => {
    expect(directionOf("long")).toBe(1);
    expect(directionOf("short")).toBe(-1);
  });
});
