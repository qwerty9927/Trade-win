import type { RefObject } from "react";

import type { DraftDrawing } from "@/features/drawings/render/DrawingPrimitive";
import type {
  ChartDrawing,
  DrawingAnchor,
  DrawingToolId,
  UpdateDrawingPayload,
} from "@/features/drawings/types/drawing";
import type {
  AnchorToScreen,
  ChartDrawingBridge,
  DragState,
  FreehandState,
  ScreenToAnchor,
} from "@/features/drawings/types/interaction";
import { type ScreenPoint, hitTestAnchor, hitTestDrawing } from "@/features/drawings/utils/geometry";
import {
  type AnyRailToolId,
  type ToolDefinition,
  getToolDefinition,
  isCursorTool,
} from "@/features/drawings/utils/toolCatalog";
import type { ChartBar } from "@/lib/market/candles";

const MAX_FREEHAND_POINTS = 1900;

/** Latest-value refs the long-lived pointer listeners read instead of stale closures. */
export interface ControllerRefs {
  readonly drag: RefObject<DragState | null>;
  readonly freehand: RefObject<FreehandState | null>;
  readonly draft: RefObject<DraftDrawing | null>;
  readonly bars: RefObject<readonly ChartBar[]>;
  readonly drawings: RefObject<readonly ChartDrawing[]>;
  readonly activeTool: RefObject<AnyRailToolId>;
  readonly selectedId: RefObject<string | null>;
}

export interface PointerHandlerDeps {
  readonly el: HTMLDivElement;
  readonly apiRef: RefObject<ChartDrawingBridge | null>;
  readonly refs: ControllerRefs;
  readonly screenToAnchor: ScreenToAnchor;
  readonly anchorToScreen: AnchorToScreen;
  readonly setDraft: (draft: DraftDrawing | null) => void;
  readonly setHoveredId: (id: string | null) => void;
  readonly commitDrawing: (tool: DrawingToolId, anchors: readonly DrawingAnchor[]) => Promise<void>;
  readonly onSelectId: (id: string | null) => void;
  readonly onDeleteDrawing: (id: string) => Promise<void>;
  readonly onUpdateDrawing: (
    id: string,
    payload: UpdateDrawingPayload,
  ) => Promise<ChartDrawing | null>;
}

export interface PointerHandlers {
  readonly onPointerDown: (event: PointerEvent) => void;
  readonly onPointerMove: (event: PointerEvent) => void;
  readonly onPointerUp: () => void;
}

/** Builds the chart pane's pointer listeners: select, drag, erase and place drawings. */
export function createPointerHandlers(deps: PointerHandlerDeps): PointerHandlers {
  return {
    onPointerDown: (event) => handlePointerDown(deps, event),
    onPointerMove: (event) => handlePointerMove(deps, event),
    onPointerUp: () => handlePointerUp(deps),
  };
}

function handlePointerDown(deps: PointerHandlerDeps, event: PointerEvent) {
  const bridge = deps.apiRef.current;
  if (!bridge || event.button !== 0) return;
  const pt = localPoint(deps.el, event);
  const toolId = deps.refs.activeTool.current;

  if (toolId === "cursor_eraser") {
    eraseAt(deps, pt);
    return;
  }

  if (isCursorTool(toolId)) {
    selectOrStartDrag(deps, bridge, pt);
    return;
  }

  placeAnchor(deps, bridge, toolId, pt);
}

function handlePointerMove(deps: PointerHandlerDeps, event: PointerEvent) {
  const bridge = deps.apiRef.current;
  if (!bridge) return;
  const pt = localPoint(deps.el, event);
  const toolId = deps.refs.activeTool.current;

  const drag = deps.refs.drag.current;
  if (drag) {
    moveDrag(deps, bridge, drag, pt);
    return;
  }

  const freehand = deps.refs.freehand.current;
  if (freehand) {
    extendFreehand(deps, freehand, pt);
    return;
  }

  previewDraft(deps, toolId, pt);

  if (isCursorTool(toolId)) {
    const hit = findHit(deps, pt);
    deps.setHoveredId(hit ? hit.id : null);
  }
}

function handlePointerUp(deps: PointerHandlerDeps) {
  const bridge = deps.apiRef.current;
  const drag = deps.refs.drag.current;
  if (drag) {
    deps.refs.drag.current = null;
    bridge?.chart.applyOptions({ handleScroll: true });
    void deps.onUpdateDrawing(drag.drawingId, { anchors: drag.origAnchors });
    return;
  }

  const freehand = deps.refs.freehand.current;
  if (freehand) {
    bridge?.chart.applyOptions({ handleScroll: true });
    const anchors = [...freehand.anchors];
    const tool = freehand.tool;
    deps.refs.freehand.current = null;
    if (anchors.length >= 1) {
      void deps.commitDrawing(tool, anchors);
    } else {
      deps.setDraft(null);
    }
  }
}

function localPoint(el: HTMLDivElement, event: PointerEvent | MouseEvent): ScreenPoint {
  const rect = el.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

function findHit(deps: PointerHandlerDeps, pt: ScreenPoint): ChartDrawing | null {
  const w = deps.el.clientWidth;
  const h = deps.el.clientHeight;
  for (const d of deps.refs.drawings.current) {
    if (hitTestDrawing(d, pt.x, pt.y, deps.anchorToScreen, w, h)) return d;
  }
  return null;
}

function eraseAt(deps: PointerHandlerDeps, pt: ScreenPoint) {
  const hit = findHit(deps, pt);
  if (hit && !hit.locked) {
    if (deps.refs.selectedId.current === hit.id) deps.onSelectId(null);
    void deps.onDeleteDrawing(hit.id);
  }
}

function selectOrStartDrag(deps: PointerHandlerDeps, bridge: ChartDrawingBridge, pt: ScreenPoint) {
  const { drawings, selectedId } = deps.refs;
  const selected = drawings.current.find((d) => d.id === selectedId.current) ?? null;
  if (selected && !selected.locked) {
    const anchorIdx = hitTestAnchor(selected.anchors, pt.x, pt.y, deps.anchorToScreen);
    if (anchorIdx !== null && startDrag(deps, bridge, selected, anchorIdx, pt)) return;
  }

  const hit = findHit(deps, pt);
  deps.onSelectId(hit ? hit.id : null);
  if (hit && !hit.locked) startDrag(deps, bridge, hit, null, pt);
}

/** Starts moving a whole drawing (`anchorIndex` null) or one anchor; false if it is off screen. */
function startDrag(
  deps: PointerHandlerDeps,
  bridge: ChartDrawingBridge,
  drawing: ChartDrawing,
  anchorIndex: number | null,
  pt: ScreenPoint,
): boolean {
  const origPts = toScreenPoints(drawing.anchors, deps.anchorToScreen);
  if (origPts.length !== drawing.anchors.length) return false;
  bridge.chart.applyOptions({ handleScroll: false });
  deps.refs.drag.current = {
    drawingId: drawing.id,
    anchorIndex,
    startPoint: pt,
    origAnchors: drawing.anchors,
    origPoints: origPts,
  };
  return true;
}

function moveDrag(
  deps: PointerHandlerDeps,
  bridge: ChartDrawingBridge,
  drag: DragState,
  pt: ScreenPoint,
) {
  const dx = pt.x - drag.startPoint.x;
  const dy = pt.y - drag.startPoint.y;
  const nextAnchors = drag.origAnchors.map((orig, idx) => {
    if (drag.anchorIndex !== null && drag.anchorIndex !== idx) return orig;
    const basePt = drag.origPoints[idx];
    if (!basePt) return orig;
    return deps.screenToAnchor({ x: basePt.x + dx, y: basePt.y + dy }) ?? orig;
  });
  bridge.primitive.setState({
    ...bridge.primitive.state,
    bars: deps.refs.bars.current,
    drawings: deps.refs.drawings.current.map((d) =>
      d.id === drag.drawingId ? { ...d, anchors: nextAnchors } : d,
    ),
    draft: null,
    selectedId: drag.drawingId,
    hoveredId: null,
    eraserActive: false,
  });
  deps.refs.drag.current = {
    ...drag,
    origAnchors: nextAnchors,
    startPoint: pt,
    origPoints: toScreenPoints(nextAnchors, deps.anchorToScreen),
  };
}

function placeAnchor(
  deps: PointerHandlerDeps,
  bridge: ChartDrawingBridge,
  toolId: DrawingToolId,
  pt: ScreenPoint,
) {
  const anchor = deps.screenToAnchor(pt);
  if (!anchor) return;
  const def = getToolDefinition(toolId);

  if (def.anchorRule.kind === "freehand") {
    bridge.chart.applyOptions({ handleScroll: false });
    deps.refs.freehand.current = { tool: toolId, anchors: [anchor], lastPt: pt };
    deps.setDraft({ tool: toolId, anchors: [anchor], style: def.defaultStyle, label: null });
    return;
  }

  if (def.anchorRule.kind === "fixed") {
    placeFixedAnchor(deps, toolId, def, def.anchorRule.count, anchor);
  }
}

/** Adds one click to a fixed-count draft, committing once the tool has all its anchors. */
function placeFixedAnchor(
  deps: PointerHandlerDeps,
  toolId: DrawingToolId,
  def: ToolDefinition,
  count: number,
  anchor: DrawingAnchor,
) {
  if (count === 1) {
    void deps.commitDrawing(toolId, [anchor]);
    return;
  }
  const current = deps.refs.draft.current;
  if (!current || current.tool !== toolId) {
    deps.setDraft({
      tool: toolId,
      anchors: [anchor, anchor],
      style: def.defaultStyle,
      label: null,
    });
    return;
  }
  const lockedAnchors = [...current.anchors.slice(0, -1), anchor];
  if (lockedAnchors.length >= count) {
    void deps.commitDrawing(toolId, lockedAnchors.slice(0, count));
  } else {
    deps.setDraft({
      ...current,
      anchors: [...lockedAnchors, anchor],
    });
  }
}

function extendFreehand(deps: PointerHandlerDeps, freehand: FreehandState, pt: ScreenPoint) {
  if (
    Math.hypot(pt.x - freehand.lastPt.x, pt.y - freehand.lastPt.y) >= 4 &&
    freehand.anchors.length < MAX_FREEHAND_POINTS
  ) {
    const nextAnchor = deps.screenToAnchor(pt);
    if (nextAnchor) {
      freehand.anchors.push(nextAnchor);
      deps.refs.freehand.current = { ...freehand, lastPt: pt };
      const def = getToolDefinition(freehand.tool);
      deps.setDraft({
        tool: freehand.tool,
        anchors: [...freehand.anchors],
        style: def.defaultStyle,
        label: null,
      });
    }
  }
}

/** Moves the last (floating) anchor of a multi-click draft to follow the pointer. */
function previewDraft(deps: PointerHandlerDeps, toolId: AnyRailToolId, pt: ScreenPoint) {
  const current = deps.refs.draft.current;
  if (current && current.tool === toolId && current.anchors.length >= 2) {
    const preview = deps.screenToAnchor(pt);
    if (preview) {
      deps.setDraft({
        ...current,
        anchors: [...current.anchors.slice(0, -1), preview],
      });
    }
  }
}

function toScreenPoints(
  anchors: readonly DrawingAnchor[],
  anchorToScreen: AnchorToScreen,
): ScreenPoint[] {
  return anchors.map(anchorToScreen).filter((p): p is ScreenPoint => p !== null);
}
