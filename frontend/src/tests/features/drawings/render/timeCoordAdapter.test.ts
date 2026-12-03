import type { ITimeScaleApi, Time } from "lightweight-charts";
import { describe, expect, test } from "vitest";

import { createTimeCoordAdapter } from "@/features/drawings/render/timeCoordAdapter";

const BAR_SPACING = 4;
const ORIGIN_X = 100;

/**
 * Mirrors lightweight-charts 5.x `logicalToCoordinate`: linear in whole bar indexes, but any
 * fractional index returns 0 (the pane's left edge).
 */
function fakeTimeScale(): ITimeScaleApi<Time> {
  return {
    logicalToCoordinate: (logical: number) =>
      Number.isInteger(logical) ? ORIGIN_X + logical * BAR_SPACING : 0,
  } as unknown as ITimeScaleApi<Time>;
}

describe("createTimeCoordAdapter().logicalToX", () => {
  test("returns the chart coordinate for a whole bar index", () => {
    const adapter = createTimeCoordAdapter(fakeTimeScale());
    expect(adapter.logicalToX(10)).toBe(140);
  });

  test("places a time between two bars between their coordinates, not at the left edge", () => {
    const adapter = createTimeCoordAdapter(fakeTimeScale());
    expect(adapter.logicalToX(10.25)).toBe(141);
    expect(adapter.logicalToX(287.75)).toBe(1251);
  });

  test("extrapolates fractional indexes before the first and after the last bar", () => {
    const adapter = createTimeCoordAdapter(fakeTimeScale());
    expect(adapter.logicalToX(-2.5)).toBe(90);
    expect(adapter.logicalToX(352.5)).toBe(1510);
  });
});
