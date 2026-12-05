import { describe, expect, it } from "vitest";

import type { FuturesFill } from "@/features/pnl/types/futuresJournal";
import { visibleFills } from "@/features/pnl/utils/fillHistory";

const fill = (trade_id: string, overrides: Partial<FuturesFill> = {}): FuturesFill => ({
  trade_id,
  product_id: "BTC-USDT",
  side: "BUY",
  price: "100",
  size: "1",
  commission: "0",
  leverage: 10,
  trade_time: "2026-12-01T10:00:00Z",
  trade_type: "FILL",
  original_trade_id: null,
  created_at: "2026-12-01T10:00:00Z",
  take_profit: null,
  stop_loss: null,
  show_on_chart: true,
  ...overrides,
});

describe("visibleFills", () => {
  it("hides reversal entries and the fills they reversed, keeping order", () => {
    const fills = [
      fill("r-1", { trade_type: "REVERSAL", original_trade_id: "a" }),
      fill("b"),
      fill("a"),
    ];

    expect(visibleFills(fills).map((f) => f.trade_id)).toEqual(["b"]);
  });

  it("keeps fills and corrections that nothing reversed", () => {
    const fills = [fill("c-1", { trade_type: "CORRECTION", original_trade_id: "a" }), fill("a")];

    expect(visibleFills(fills).map((f) => f.trade_id)).toEqual(["c-1", "a"]);
  });
});
