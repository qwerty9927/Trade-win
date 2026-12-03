import { describe, expect, test } from "vitest";

import { renderOneDrawing } from "@/features/drawings/render/renderDrawing";
import type {
  DrawingAnchor,
  DrawingStyle,
  DrawingToolId,
} from "@/features/drawings/types/drawing";
import type { ScreenPoint } from "@/features/drawings/utils/geometry";
import type { ChartBar } from "@/lib/market/candles";

const BASE_TIME = 1_700_000_000;
const WIDTH = 800;
const HEIGHT = 400;

const ALL_TOOLS: readonly DrawingToolId[] = [
  "trendline",
  "ray",
  "extended_line",
  "horizontal_line",
  "horizontal_ray",
  "vertical_line",
  "parallel_channel",
  "fib_retracement",
  "trend_based_fib_extension",
  "long_position",
  "short_position",
  "anchored_vwap",
  "price_range",
  "date_range",
  "date_and_price_range",
  "brush",
  "highlighter",
  "arrow",
  "arrow_mark_up",
  "arrow_mark_down",
  "rectangle",
  "circle",
  "triangle",
  "text",
  "callout",
  "price_label",
];

const STYLE: DrawingStyle = {
  color: "#2962ff",
  line_width: 2,
  line_style: "dashed",
  fill_color: null,
  fill_opacity: null,
};

const ANCHORS: readonly DrawingAnchor[] = [
  { time: BASE_TIME + 600, price: "100" },
  { time: BASE_TIME + 3_000, price: "130" },
  { time: BASE_TIME + 5_400, price: "115" },
];

const BARS: readonly ChartBar[] = [0, 1, 2, 3, 4].map((i) => ({
  time: BASE_TIME + i * 1_200,
  open: 100 + i,
  high: 105 + i,
  low: 95 + i,
  close: 102 + i,
  volume: 10 + i,
}));

type Call = readonly [string, ...unknown[]];

interface RenderOptions {
  readonly anchors?: readonly DrawingAnchor[];
  readonly label?: string | null;
  readonly selected?: boolean;
  readonly eraseHover?: boolean;
}

function round(value: unknown): unknown {
  return typeof value === "number" ? Math.round(value * 1000) / 1000 : value;
}

function normalize(arg: unknown): unknown {
  return Array.isArray(arg) ? arg.map(round) : round(arg);
}

/** Fake 2D context that records every method call and property write, in order. */
function recordingContext(): { ctx: CanvasRenderingContext2D; calls: Call[] } {
  const calls: Call[] = [];
  const ctx = new Proxy<Record<string, unknown>>(
    {},
    {
      get(_target, prop: string) {
        if (prop === "measureText") {
          return (text: string) => {
            calls.push(["measureText", text]);
            return { width: text.length * 6 };
          };
        }
        return (...args: unknown[]) => {
          calls.push([prop, ...args.map(normalize)]);
        };
      },
      set(_target, prop: string, value: unknown) {
        calls.push([`set ${prop}`, normalize(value)]);
        return true;
      },
    },
  );
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

const timeToX = (time: number): number | null => (time - BASE_TIME) / 10;
const priceToY = (price: number): number | null => HEIGHT - price * 2;

function toPoints(anchors: readonly DrawingAnchor[]): ScreenPoint[] {
  return anchors.map((a) => ({ x: timeToX(a.time) ?? 0, y: priceToY(Number(a.price)) ?? 0 }));
}

function render(tool: DrawingToolId, options: RenderOptions = {}): Call[] {
  const anchors = options.anchors ?? ANCHORS;
  const { ctx, calls } = recordingContext();
  renderOneDrawing(
    ctx,
    { tool, anchors, style: STYLE, label: options.label ?? null },
    toPoints(anchors),
    BARS,
    priceToY,
    timeToX,
    WIDTH,
    HEIGHT,
    options.selected ?? false,
    options.eraseHover ?? false,
  );
  return calls;
}

describe("renderOneDrawing canvas calls", () => {
  test.each(ALL_TOOLS)("%s with full anchors", (tool) => {
    expect(render(tool)).toMatchSnapshot();
  });

  test.each(ALL_TOOLS)("%s with a single anchor", (tool) => {
    expect(render(tool, { anchors: ANCHORS.slice(0, 1) })).toMatchSnapshot();
  });

  test("labelled horizontal line, selected and erase-hovered", () => {
    const calls = render("horizontal_line", { label: "Support", selected: true, eraseHover: true });
    expect(calls).toMatchSnapshot();
  });

  test("labelled text badge", () => {
    expect(render("text", { label: "Note" })).toMatchSnapshot();
  });

  test.each([
    {
      tool: "long_position" as const,
      prices: ["100", "130", "85"],
      texts: [
        "Target 130.00 (+30.00%) · +200.00",
        "Stop 85.00 (-15.00%) · -100.00",
        "Long · R:R 2.00 · Qty 6.6667",
      ],
    },
    {
      tool: "short_position" as const,
      prices: ["100", "85", "110"],
      texts: [
        "Target 85.00 (-15.00%) · +150.00",
        "Stop 110.00 (+10.00%) · -100.00",
        "Short · R:R 1.50 · Qty 10",
      ],
    },
  ])("$tool badges show levels, R:R, quantity and net P&L for the default account", ({ tool, prices, texts }) => {
    const anchors = prices.map((price, i) => ({ time: BASE_TIME + 600 + i * 2_400, price }));

    const drawn = render(tool, { anchors })
      .filter(([method]) => method === "fillText")
      .map(([, text]) => text);

    expect(drawn).toEqual(texts);
  });

  test("draws nothing without points", () => {
    expect(render("trendline", { anchors: [] })).toEqual([]);
  });
});
