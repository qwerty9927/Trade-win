import { describe, expect, it } from "vitest";

import type { ChartDrawing } from "@/features/drawings/types/drawing";
import {
  type TimeCoordAdapter,
  computeAnchoredVwap,
  computePositionMetrics,
  hitTestDrawing,
  projectTimeToX,
  projectXToTime,
} from "@/features/drawings/utils/geometry";
import type { ChartBar } from "@/lib/market/candles";

const BARS: ChartBar[] = [
  { time: 1000, open: 100, high: 110, low: 95, close: 105, volume: 10 },
  { time: 4600, open: 105, high: 115, low: 100, close: 110, volume: 20 },
  { time: 8200, open: 110, high: 120, low: 108, close: 118, volume: 30 },
];

const LINEAR_ADAPTER: TimeCoordAdapter = {
  timeToX: (time) => {
    const idx = BARS.findIndex((b) => b.time === time);
    return idx >= 0 ? idx * 100 : null;
  },
  xToTime: (x) => {
    const idx = x / 100;
    return Number.isInteger(idx) && idx >= 0 && idx < BARS.length ? BARS[idx].time : null;
  },
  logicalToX: (logical) => logical * 100,
  xToLogical: (x) => x / 100,
};

describe("cross-interval time projection", () => {
  it("interpolates timestamps between 1h bars and extrapolates future timestamps", () => {
    expect(projectTimeToX(2800, BARS, LINEAR_ADAPTER)).toBeCloseTo(50);
    expect(projectTimeToX(15400, BARS, LINEAR_ADAPTER)).toBeCloseTo(400);
    expect(projectTimeToX(-2600, BARS, LINEAR_ADAPTER)).toBeCloseTo(-100);
  });

  it("maps x pixels back to interpolated and extrapolated timestamps", () => {
    expect(projectXToTime(50, BARS, LINEAR_ADAPTER)).toBe(2800);
    expect(projectXToTime(400, BARS, LINEAR_ADAPTER)).toBe(15400);
  });
});

describe("drawing hit testing & indicator math", () => {
  it("detects hits on trendline segments", () => {
    const trendline: ChartDrawing = {
      id: "d1",
      product_id: "BTC-USD",
      interval: null,
      tool: "trendline",
      anchors: [
        { time: 1000, price: "100" },
        { time: 4600, price: "200" },
      ],
      style: { color: "#2962ff", line_width: 2, line_style: "solid", fill_color: null, fill_opacity: null },
      label: null,
      locked: false,
      visible: true,
      created_at: "",
      updated_at: "",
    };
    const toPoint = (a: { time: number; price: string }) => ({
      x: a.time === 1000 ? 0 : 100,
      y: Number(a.price),
    });

    expect(hitTestDrawing(trendline, 50, 150, toPoint, 800, 600)).toBe(true);
    expect(hitTestDrawing(trendline, 50, 220, toPoint, 800, 600)).toBe(false);
  });

  it("computes anchored VWAP and position metrics", () => {
    const vwap = computeAnchoredVwap(BARS, 4600);
    expect(vwap).toHaveLength(2);
    expect(vwap[0].value).toBeCloseTo((115 + 100 + 110) / 3);

    const metrics = computePositionMetrics(false, 100, 120);
    expect(metrics.target).toBe(120);
    expect(metrics.stop).toBe(90);
    expect(metrics.rrRatio).toBeCloseTo(2);
  });
});
