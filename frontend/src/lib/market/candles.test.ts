import { describe, expect, it } from "vitest";

import type { Candle } from "@/lib/api/types";
import { isUpBar, lastBar, toChartBars } from "@/lib/market/candles";

const candle = (time: number, close: string): Candle => ({
  time,
  open: "100",
  high: "110",
  low: "90",
  close,
  volume: "1.5",
});

describe("toChartBars", () => {
  it("parses decimals, sorts oldest first and keeps one bar per time", () => {
    const bars = toChartBars([candle(120, "101"), candle(60, "99"), candle(120, "105")]);

    expect(bars).toEqual([
      { time: 60, open: 100, high: 110, low: 90, close: 99, volume: 1.5 },
      { time: 120, open: 100, high: 110, low: 90, close: 105, volume: 1.5 },
    ]);
  });

  it("drops rows with non-numeric values", () => {
    expect(toChartBars([candle(60, "oops")])).toEqual([]);
  });
});

describe("bar helpers", () => {
  it("detects up bars and returns the last bar", () => {
    expect(isUpBar({ open: 1, high: 2, low: 1, close: 1 })).toBe(true);
    expect(isUpBar({ open: 2, high: 2, low: 1, close: 1 })).toBe(false);
    expect(lastBar([1, 2, 3])).toBe(3);
    expect(lastBar([])).toBeNull();
  });
});
