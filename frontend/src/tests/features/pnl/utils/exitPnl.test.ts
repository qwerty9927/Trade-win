import { describe, expect, it } from "vitest";

import type { FuturesFill } from "@/features/pnl/types/futuresJournal";
import { exitPnl, pnlAtLevel } from "@/features/pnl/utils/exitPnl";

const fill = (overrides: Partial<FuturesFill> = {}): FuturesFill => ({
  trade_id: "t1",
  product_id: "BTC-USD",
  side: "BUY",
  price: "44700",
  size: "0.01677852",
  commission: "0",
  leverage: 30,
  trade_time: "2026-12-05T07:55:00.000Z",
  trade_type: "FILL",
  original_trade_id: null,
  created_at: "2026-12-05T07:55:00.000Z",
  take_profit: "46000",
  stop_loss: "43000",
  show_on_chart: true,
  ...overrides,
});

describe("exitPnl", () => {
  it("prices a buy's profit at TP and loss at SL", () => {
    const pnl = exitPnl(fill());

    expect(pnl.takeProfit).toBeCloseTo(21.812076, 6);
    expect(pnl.stopLoss).toBeCloseTo(-28.523484, 6);
  });

  it("flips the sign for a sell", () => {
    const pnl = exitPnl(fill({ side: "SELL", size: "2", price: "100", take_profit: "88", stop_loss: "104" }));

    expect(pnl.takeProfit).toBe(24);
    expect(pnl.stopLoss).toBe(-8);
  });

  it("returns null for levels the fill doesn't have", () => {
    expect(exitPnl(fill({ take_profit: null, stop_loss: null }))).toEqual({ takeProfit: null, stopLoss: null });
  });
});

describe("pnlAtLevel", () => {
  it("prices any typed level against the fill's entry and size", () => {
    expect(pnlAtLevel(fill(), 45_000)).toBeCloseTo(5.033556, 6);
    expect(pnlAtLevel(fill({ side: "SELL", size: "2", price: "100" }), 90)).toBe(20);
  });

  it("returns null without a level", () => {
    expect(pnlAtLevel(fill(), null)).toBeNull();
  });
});
