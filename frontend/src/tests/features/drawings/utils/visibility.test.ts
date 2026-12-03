import { describe, expect, it } from "vitest";

import type { ChartDrawing } from "@/features/drawings/types/drawing";
import {
  describeHideAllAction,
  formatDrawingRowDetail,
  summarizeDrawingVisibility,
} from "@/features/drawings/utils/visibility";

function makeDrawing(overrides: Partial<ChartDrawing> = {}): ChartDrawing {
  return {
    id: "d1",
    product_id: "BTC-USD",
    interval: null,
    tool: "trendline",
    anchors: [{ time: 1700000000, price: "60123.45" }],
    style: {
      color: "#2962ff",
      line_width: 2,
      line_style: "solid",
      fill_color: null,
      fill_opacity: null,
    },
    label: null,
    locked: false,
    visible: true,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

describe("summarizeDrawingVisibility", () => {
  it("reports empty state cleanly", () => {
    expect(summarizeDrawingVisibility([])).toEqual({
      total: 0,
      visibleCount: 0,
      hiddenCount: 0,
      allHidden: false,
      someHidden: false,
    });
  });

  it("reports all visible, mixed, and all hidden states", () => {
    expect(summarizeDrawingVisibility([{ visible: true }, { visible: true }])).toEqual({
      total: 2,
      visibleCount: 2,
      hiddenCount: 0,
      allHidden: false,
      someHidden: false,
    });

    expect(summarizeDrawingVisibility([{ visible: true }, { visible: false }])).toEqual({
      total: 2,
      visibleCount: 1,
      hiddenCount: 1,
      allHidden: false,
      someHidden: true,
    });

    expect(summarizeDrawingVisibility([{ visible: false }, { visible: false }])).toEqual({
      total: 2,
      visibleCount: 0,
      hiddenCount: 2,
      allHidden: true,
      someHidden: false,
    });
  });
});

describe("describeHideAllAction", () => {
  it("says what clicking the hide-all checkbox will do in each state", () => {
    const describeFor = (visible: boolean[]) =>
      describeHideAllAction(
        summarizeDrawingVisibility(visible.map((v) => ({ visible: v }))),
        "BTC-USD",
      );

    expect(describeFor([])).toBe("No drawings on BTC-USD");
    expect(describeFor([true, true])).toBe("Hide all 2 drawings (BTC-USD)");
    expect(describeFor([true, false, true])).toBe(
      "1 of 3 hidden. Click to hide the other 2 (BTC-USD)",
    );
    expect(describeFor([false, false])).toBe("Show all 2 drawings (BTC-USD)");
    expect(describeFor([true])).toBe("Hide all 1 drawing (BTC-USD)");
  });
});

describe("formatDrawingRowDetail", () => {
  it("prefers trimmed label and falls back to first anchor price", () => {
    expect(formatDrawingRowDetail(makeDrawing({ label: "  Breakout  " }))).toBe("Breakout");
    expect(formatDrawingRowDetail(makeDrawing({ label: "   " }))).toBe("60123.45");
    expect(formatDrawingRowDetail(makeDrawing({ label: null, anchors: [] }))).toBe("");
  });
});
