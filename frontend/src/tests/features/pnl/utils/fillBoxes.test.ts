import { describe, expect, it } from "vitest";

import type { FuturesFill } from "@/features/pnl/types/futuresJournal";
import { FILL_BOX_BARS, fillBoxes } from "@/features/pnl/utils/fillBoxes";

const HOUR = 3600;
const fill = (trade_id: string, overrides: Partial<FuturesFill> = {}): FuturesFill => ({
  trade_id,
  product_id: "BTC-USD",
  side: "BUY",
  price: "100",
  size: "0.5",
  commission: "0",
  leverage: 10,
  trade_time: "2026-12-05T08:00:00.000Z",
  trade_type: "FILL",
  original_trade_id: null,
  created_at: "2026-12-05T08:00:01.000Z",
  take_profit: "120",
  stop_loss: "90",
  show_on_chart: true,
  ...overrides,
});

describe("fillBoxes", () => {
  it("draws a long box from entry, take profit and stop loss", () => {
    const [box] = fillBoxes([fill("a")], HOUR);
    const start = Date.parse("2026-12-05T08:00:00.000Z") / 1000;

    expect(box?.drawing).toMatchObject({
      id: "fill:a",
      product_id: "BTC-USD",
      tool: "long_position",
      locked: true,
      visible: true,
      anchors: [
        { time: start, price: "100" },
        { time: start + FILL_BOX_BARS * HOUR, price: "120" },
        { time: start + FILL_BOX_BARS * HOUR, price: "90" },
      ],
    });
  });

  it("sizes the box at the fill's own quantity with no fee", () => {
    const [box] = fillBoxes([fill("a")], HOUR);

    // risk 0.5 × |100 − 90| = 5 → the box sizes 5 ÷ 10 = 0.5 units
    expect(box?.account).toMatchObject({ riskMode: "amount", risk: 5, feeRatePct: 0 });
    expect(box?.account.accountSize).toBeGreaterThan(1e12);
  });

  it("draws a sell as a short box", () => {
    const [box] = fillBoxes([fill("s", { side: "SELL", take_profit: "80", stop_loss: "110" })], HOUR);

    expect(box?.drawing.tool).toBe("short_position");
  });

  it("skips hidden fills, fills without levels, reversals and reversed fills", () => {
    const fills = [
      fill("hidden", { show_on_chart: false }),
      fill("bare", { take_profit: null, stop_loss: null }),
      fill("r", { trade_type: "REVERSAL", original_trade_id: "gone" }),
      fill("gone"),
      fill("kept"),
    ];

    expect(fillBoxes(fills, HOUR).map((box) => box.drawing.id)).toEqual(["fill:kept"]);
  });
});
