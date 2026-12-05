import { describe, expect, it } from "vitest";

import type { FuturesPosition } from "@/features/pnl/types/futuresJournal";
import { livePositionPnl } from "@/features/pnl/utils/livePosition";

const position = (overrides: Partial<FuturesPosition> = {}): FuturesPosition => ({
  product_id: "BTC-USDT",
  side: "LONG",
  size: "2",
  entry_price: "100",
  leverage: 10,
  realized_pnl: "0",
  fees_paid: "0",
  fill_count: 1,
  ...overrides,
});

describe("livePositionPnl", () => {
  it("prices a long at the last price", () => {
    const live = livePositionPnl(position(), 110, 0.4);

    expect(live).not.toBeNull();
    expect(live?.unrealized).toBeCloseTo(20);
    // margin = 100 × 2 / 10 = 20, so ROE = 100%
    expect(live?.initialMargin).toBeCloseTo(20);
    expect(live?.roePct).toBeCloseTo(100);
    expect(live?.notional).toBeCloseTo(220);
  });

  it("prices a short the other way round", () => {
    const live = livePositionPnl(position({ side: "SHORT", size: "1" }), 90, 0.4);

    expect(live?.unrealized).toBeCloseTo(10);
    expect(live?.roePct).toBeCloseTo(100);
  });

  it("puts the long liquidation price below the entry and the short one above", () => {
    const long = livePositionPnl(position(), 100, 0.4);
    const short = livePositionPnl(position({ side: "SHORT" }), 100, 0.4);

    // Binance isolated, first bracket: (20 − 200) / (2 × 0.004 − 2) = 90.36…
    expect(long?.liquidation).toBeCloseTo(90.3614, 3);
    expect(short?.liquidation).toBeGreaterThan(100);
  });

  it("returns null when flat, without a price, or for a bad entry", () => {
    expect(livePositionPnl(position({ side: "FLAT", size: "0", entry_price: null }), 100, 0.4)).toBeNull();
    expect(livePositionPnl(position(), null, 0.4)).toBeNull();
    expect(livePositionPnl(position({ entry_price: "abc" }), 100, 0.4)).toBeNull();
    expect(livePositionPnl(position({ leverage: null }), 100, 0.4)).toBeNull();
  });
});
