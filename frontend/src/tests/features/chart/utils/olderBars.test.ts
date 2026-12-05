import { describe, expect, it } from "vitest";

import { olderPageEnd, withOlderPage } from "@/features/chart/utils/olderBars";
import type { ChartBar } from "@/lib/market/candles";

const bar = (time: number): ChartBar => ({ time, open: 1, high: 1, low: 1, close: 1, volume: 1 });

describe("olderPageEnd", () => {
  it("asks for the page ending one second before the oldest loaded bar", () => {
    expect(olderPageEnd([bar(600), bar(660)], [], 100)).toBe(599);
    expect(olderPageEnd([bar(600)], [bar(0), bar(60)], 100)).toBe(-1);
  });

  it("stops when nothing is loaded or the series is full", () => {
    expect(olderPageEnd([], [], 100)).toBeNull();
    expect(olderPageEnd([bar(120)], [bar(0), bar(60)], 3)).toBeNull();
  });
});

describe("withOlderPage", () => {
  it("puts the new page in front, keeping only bars older than what is loaded", () => {
    const loaded = [bar(120), bar(180)];

    const result = withOlderPage(loaded, [bar(0), bar(60), bar(120)], 120);

    expect(result.bars.map((b) => b.time)).toEqual([0, 60, 120, 180]);
    expect(result.bars[2]).toBe(loaded[0]);
    expect(result.done).toBe(false);
  });

  it("does not prepend a page that was already loaded by an overlapping request", () => {
    const loaded = [bar(0), bar(60)];

    const result = withOlderPage(loaded, [bar(0), bar(60)], 120);

    expect(result.bars).toBe(loaded);
    expect(result.done).toBe(false);
  });

  it("is done when the page brings nothing older", () => {
    const loaded = [bar(120)];

    const result = withOlderPage(loaded, [bar(120), bar(180)], 120);

    expect(result.bars).toBe(loaded);
    expect(result.done).toBe(true);
  });
});
