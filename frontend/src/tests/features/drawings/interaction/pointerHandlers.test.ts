import { describe, expect, test, vi } from "vitest";

import {
  type ControllerRefs,
  type PointerHandlerDeps,
  createPointerHandlers,
} from "@/features/drawings/interaction/pointerHandlers";
import type { DraftDrawing } from "@/features/drawings/render/DrawingPrimitive";
import type { ChartDrawing, DrawingAnchor } from "@/features/drawings/types/drawing";
import type { ChartDrawingBridge } from "@/features/drawings/types/interaction";
import type { ScreenPoint } from "@/features/drawings/utils/geometry";
import type { AnyRailToolId } from "@/features/drawings/utils/toolCatalog";

/** 1 px = 1 s on x, 1 px = 1 price unit on y, origin at the pane's top-left. */
const screenToAnchor = (pt: ScreenPoint): DrawingAnchor => ({ time: pt.x, price: String(pt.y) });
const anchorToScreen = (a: DrawingAnchor): ScreenPoint => ({ x: a.time, y: Number(a.price) });

const FLAT_LINE: readonly DrawingAnchor[] = [
  { time: 0, price: "100" },
  { time: 200, price: "100" },
];

function drawing(id: string, anchors: readonly DrawingAnchor[], locked = false): ChartDrawing {
  return {
    id,
    product_id: "BTC-USD",
    interval: null,
    tool: "trendline",
    anchors,
    style: {
      color: "#2962ff",
      line_width: 2,
      line_style: "solid",
      fill_color: null,
      fill_opacity: null,
    },
    label: null,
    locked,
    visible: true,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };
}

function pointer(x: number, y: number, button = 0): PointerEvent {
  return { clientX: x, clientY: y, button } as PointerEvent;
}

function setup(
  activeTool: AnyRailToolId,
  drawings: readonly ChartDrawing[] = [],
  selectedId: string | null = null,
) {
  const bridge = {
    chart: { applyOptions: vi.fn() },
    primitive: { setState: vi.fn() },
  } as unknown as ChartDrawingBridge;
  const refs: ControllerRefs = {
    drag: { current: null },
    freehand: { current: null },
    draft: { current: null },
    bars: { current: [] },
    drawings: { current: drawings },
    activeTool: { current: activeTool },
    selectedId: { current: selectedId },
  };
  const setDraft = vi.fn((draft: DraftDrawing | null) => {
    refs.draft.current = draft;
  });
  const deps: PointerHandlerDeps = {
    el: {
      getBoundingClientRect: () => ({ left: 0, top: 0 }),
      clientWidth: 800,
      clientHeight: 400,
    } as unknown as HTMLDivElement,
    apiRef: { current: bridge },
    refs,
    screenToAnchor,
    anchorToScreen,
    setDraft,
    setHoveredId: vi.fn(),
    commitDrawing: vi.fn(async () => {}),
    onSelectId: vi.fn(),
    onDeleteDrawing: vi.fn(async () => {}),
    onUpdateDrawing: vi.fn(async () => null),
  };
  return { deps, refs, bridge, handlers: createPointerHandlers(deps) };
}

describe("createPointerHandlers", () => {
  test("ignores non-primary buttons", () => {
    const { deps, handlers } = setup("horizontal_line");
    handlers.onPointerDown(pointer(10, 20, 2));
    expect(deps.commitDrawing).not.toHaveBeenCalled();
  });

  test("commits a one-anchor tool on the first click", () => {
    const { deps, handlers } = setup("horizontal_line");
    handlers.onPointerDown(pointer(10, 20));
    expect(deps.commitDrawing).toHaveBeenCalledWith("horizontal_line", [{ time: 10, price: "20" }]);
  });

  test("a two-anchor tool drafts, previews on move, then commits on the second click", () => {
    const { deps, refs, handlers } = setup("trendline");
    handlers.onPointerDown(pointer(10, 20));
    expect(refs.draft.current?.anchors).toEqual([
      { time: 10, price: "20" },
      { time: 10, price: "20" },
    ]);

    handlers.onPointerMove(pointer(50, 60));
    expect(refs.draft.current?.anchors[1]).toEqual({ time: 50, price: "60" });

    handlers.onPointerDown(pointer(90, 30));
    expect(deps.commitDrawing).toHaveBeenCalledWith("trendline", [
      { time: 10, price: "20" },
      { time: 90, price: "30" },
    ]);
  });

  test("freehand tools collect points while moving and commit on release", () => {
    const { deps, bridge, handlers } = setup("brush");
    handlers.onPointerDown(pointer(0, 0));
    handlers.onPointerMove(pointer(1, 1)); // under the 4 px step, skipped
    handlers.onPointerMove(pointer(10, 0));
    handlers.onPointerUp();

    expect(bridge.chart.applyOptions).toHaveBeenNthCalledWith(1, { handleScroll: false });
    expect(bridge.chart.applyOptions).toHaveBeenLastCalledWith({ handleScroll: true });
    expect(deps.commitDrawing).toHaveBeenCalledWith("brush", [
      { time: 0, price: "0" },
      { time: 10, price: "0" },
    ]);
  });

  test("the eraser deletes an unlocked hit and clears its selection", () => {
    const { deps, handlers } = setup("cursor_eraser", [drawing("d1", FLAT_LINE)], "d1");
    handlers.onPointerDown(pointer(100, 100));
    expect(deps.onSelectId).toHaveBeenCalledWith(null);
    expect(deps.onDeleteDrawing).toHaveBeenCalledWith("d1");
  });

  test("the eraser leaves locked drawings alone", () => {
    const { deps, handlers } = setup("cursor_eraser", [drawing("d1", FLAT_LINE, true)]);
    handlers.onPointerDown(pointer(100, 100));
    expect(deps.onDeleteDrawing).not.toHaveBeenCalled();
  });

  test("dragging a drawing moves every anchor and saves on release", () => {
    const { deps, bridge, handlers } = setup("cursor_cross", [drawing("d1", FLAT_LINE)]);
    handlers.onPointerDown(pointer(100, 100));
    expect(deps.onSelectId).toHaveBeenCalledWith("d1");

    handlers.onPointerMove(pointer(110, 90));
    expect(bridge.primitive.setState).toHaveBeenCalledTimes(1);

    handlers.onPointerUp();
    expect(deps.onUpdateDrawing).toHaveBeenCalledWith("d1", {
      anchors: [
        { time: 10, price: "90" },
        { time: 210, price: "90" },
      ],
    });
  });

  test("grabbing an anchor of the selected drawing moves only that anchor", () => {
    const { deps, handlers } = setup("cursor_cross", [drawing("d1", FLAT_LINE)], "d1");
    handlers.onPointerDown(pointer(200, 100));
    handlers.onPointerMove(pointer(220, 80));
    handlers.onPointerUp();
    expect(deps.onSelectId).not.toHaveBeenCalled();
    expect(deps.onUpdateDrawing).toHaveBeenCalledWith("d1", {
      anchors: [
        { time: 0, price: "100" },
        { time: 220, price: "80" },
      ],
    });
  });

  test("hovering with a cursor tool reports the drawing under the pointer", () => {
    const { deps, handlers } = setup("cursor_cross", [drawing("d1", FLAT_LINE)]);
    handlers.onPointerMove(pointer(100, 101));
    handlers.onPointerMove(pointer(100, 300));
    expect(deps.setHoveredId).toHaveBeenNthCalledWith(1, "d1");
    expect(deps.setHoveredId).toHaveBeenNthCalledWith(2, null);
  });

  test("clicking empty space with a cursor tool clears the selection", () => {
    const { deps, handlers } = setup("cursor_cross", [], "d1");
    handlers.onPointerDown(pointer(5, 5));
    expect(deps.onSelectId).toHaveBeenCalledWith(null);
  });
});
