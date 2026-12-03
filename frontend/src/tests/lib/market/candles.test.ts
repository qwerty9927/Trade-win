import { describe, expect, it } from "vitest";

import {
  type ChartBar,
  diffBars,
  findBarAt,
  isUpBar,
  lastBar,
  mergeOlderBars,
  toChartBars,
} from "@/lib/market/candles";
import type { Candle } from "@/types/market";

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

describe("diffBars", () => {
  const a: ChartBar = { time: 0, open: 1, high: 1, low: 1, close: 1, volume: 1 };
  const b: ChartBar = { ...a, time: 60 };
  const c: ChartBar = { ...a, time: 120 };

  it("updates in place when only the tail changed or one bar was appended", () => {
    const changedTail = { ...b, close: 2 };

    expect(diffBars([a, b], [a, changedTail])).toEqual({ kind: "update", bars: [changedTail] });
    expect(diffBars([a, b], [a, b, c])).toEqual({ kind: "update", bars: [b, c] });
  });

  it("prepends when older bars were added in front of the same series", () => {
    expect(diffBars([b, c], [a, b, c])).toEqual({ kind: "prepend", added: 1 });
    expect(diffBars([c], [a, b, c])).toEqual({ kind: "prepend", added: 2 });
    expect(diffBars([b, c], [a, { ...b }, c])).toEqual({ kind: "reset" });
  });

  it("resets for new history, a different start, or earlier changes", () => {
    expect(diffBars([], [a])).toEqual({ kind: "reset" });
    expect(diffBars([a, b], [b, c])).toEqual({ kind: "reset" });
    expect(diffBars([a, b, c], [{ ...a }, b, c])).toEqual({ kind: "reset" });
    expect(diffBars([a], [a, b, c])).toEqual({ kind: "reset" });
  });
});

describe("mergeOlderBars", () => {
  const bar = (time: number): ChartBar => ({ time, open: 1, high: 1, low: 1, close: 1, volume: 1 });

  it("keeps only older bars before the current series and reuses current bars", () => {
    const current = [bar(120), bar(180)];
    const older = [bar(0), bar(60), bar(120)];

    const merged = mergeOlderBars(older, current);

    expect(merged.map((b) => b.time)).toEqual([0, 60, 120, 180]);
    expect(merged[2]).toBe(current[0]);
  });

  it("returns the current series itself when nothing older is loaded", () => {
    const current = [bar(60)];

    expect(mergeOlderBars([], current)).toBe(current);
    expect(mergeOlderBars([bar(0)], [])).toEqual([]);
  });
});

describe("findBarAt", () => {
  const bars: ChartBar[] = [60, 120, 180, 240].map((time) => ({
    time,
    open: 1,
    high: 2,
    low: 0.5,
    close: 1.5,
    volume: 3,
  }));

  it("returns the bar whose time matches exactly", () => {
    expect(findBarAt(bars, 60)).toBe(bars[0]);
    expect(findBarAt(bars, 180)).toBe(bars[2]);
    expect(findBarAt(bars, 240)).toBe(bars[3]);
  });

  it("returns null when no bar has that time", () => {
    expect(findBarAt(bars, 100)).toBeNull();
    expect(findBarAt(bars, 0)).toBeNull();
    expect(findBarAt(bars, 999)).toBeNull();
  });

  it("returns null for an empty series", () => {
    expect(findBarAt([], 60)).toBeNull();
  });
});
