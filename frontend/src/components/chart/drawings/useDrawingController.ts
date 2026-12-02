"use client";

import type { IChartApi, ISeriesApi, UTCTimestamp } from "lightweight-charts";
import { useCallback, useEffect, useRef, useState } from "react";

import type { DraftDrawing, DrawingPrimitive } from "@/components/chart/drawings/DrawingPrimitive";
import type {
  ChartDrawing,
  CreateDrawingPayload,
  DrawingAnchor,
  DrawingToolId,
  UpdateDrawingPayload,
} from "@/lib/api/types";
import {
  type AnyRailToolId,
  getToolDefinition,
  isCursorTool,
} from "@/lib/drawings/catalog";
import {
  type ScreenPoint,
  type TimeCoordAdapter,
  hitTestAnchor,
  hitTestDrawing,
  projectTimeToX,
  projectXToTime,
} from "@/lib/drawings/geometry";
import type { ChartBar } from "@/lib/market/candles";
import { decimalsFor } from "@/lib/market/format";

export interface ChartDrawingBridge {
  readonly chart: IChartApi;
  readonly candles: ISeriesApi<"Candlestick">;
  readonly primitive: DrawingPrimitive;
}

interface DragState {
  readonly drawingId: string;
  readonly anchorIndex: number | null;
  readonly startPoint: ScreenPoint;
  readonly origAnchors: readonly DrawingAnchor[];
  readonly origPoints: readonly ScreenPoint[];
}

interface UseDrawingControllerArgs {
  readonly containerRef: React.RefObject<HTMLDivElement | null>;
  readonly apiRef: React.RefObject<ChartDrawingBridge | null>;
  readonly symbol: string;
  readonly bars: readonly ChartBar[];
  readonly priceIncrement: string;
  readonly activeToolId: AnyRailToolId;
  readonly drawings: readonly ChartDrawing[];
  readonly selectedId: string | null;
  readonly onSelectId: (id: string | null) => void;
  readonly onToolComplete: () => void;
  readonly onCreateDrawing: (payload: CreateDrawingPayload) => Promise<ChartDrawing | null>;
  readonly onUpdateDrawing: (
    id: string,
    payload: UpdateDrawingPayload,
  ) => Promise<ChartDrawing | null>;
  readonly onDeleteDrawing: (id: string) => Promise<void>;
  readonly onRequestAnnotationEdit: (drawingId: string) => void;
}

const MAX_FREEHAND_POINTS = 1900;

export function useDrawingController({
  containerRef,
  apiRef,
  symbol,
  bars,
  priceIncrement,
  activeToolId,
  drawings,
  selectedId,
  onSelectId,
  onToolComplete,
  onCreateDrawing,
  onUpdateDrawing,
  onDeleteDrawing,
  onRequestAnnotationEdit,
}: UseDrawingControllerArgs) {
  const [draft, setDraft] = useState<DraftDrawing | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const dragRef = useRef<DragState | null>(null);
  const freehandRef = useRef<{
    readonly tool: DrawingToolId;
    readonly anchors: DrawingAnchor[];
    readonly lastPt: ScreenPoint;
  } | null>(null);
  const draftRef = useRef<DraftDrawing | null>(null);
  const barsRef = useRef(bars);
  const drawingsRef = useRef(drawings);
  const activeToolRef = useRef(activeToolId);
  const selectedIdRef = useRef(selectedId);
  const priceIncRef = useRef(priceIncrement);

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);
  useEffect(() => {
    barsRef.current = bars;
  }, [bars]);
  useEffect(() => {
    drawingsRef.current = drawings;
  }, [drawings]);
  useEffect(() => {
    priceIncRef.current = priceIncrement;
  }, [priceIncrement]);
  useEffect(() => {
    activeToolRef.current = activeToolId;
    freehandRef.current = null;
  }, [activeToolId]);
  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  const activeDraft = draft && draft.tool === activeToolId ? draft : null;

  const cancelDraft = useCallback(() => {
    setDraft(null);
    freehandRef.current = null;
    apiRef.current?.chart.applyOptions({ handleScroll: true });
  }, [apiRef]);

  const buildAdapter = useCallback((): TimeCoordAdapter | null => {
    const bridge = apiRef.current;
    if (!bridge) return null;
    const timeScale = bridge.chart.timeScale();
    return {
      timeToX: (time) => timeScale.timeToCoordinate(time as UTCTimestamp),
      xToTime: (x) => {
        const t = timeScale.coordinateToTime(x);
        return typeof t === "number" ? t : null;
      },
      logicalToX: (logical) => timeScale.logicalToCoordinate(logical as never),
      xToLogical: (x) => timeScale.coordinateToLogical(x),
    };
  }, [apiRef]);

  const screenToAnchor = useCallback(
    (pt: ScreenPoint): DrawingAnchor | null => {
      const bridge = apiRef.current;
      const adapter = buildAdapter();
      if (!bridge || !adapter) return null;
      const time = projectXToTime(pt.x, barsRef.current, adapter);
      const price = bridge.candles.coordinateToPrice(pt.y);
      if (time === null || price === null || !Number.isFinite(price) || price < 0) return null;
      const precision = Math.min(8, Math.max(2, decimalsFor(priceIncRef.current)));
      return { time, price: price.toFixed(precision) };
    },
    [apiRef, buildAdapter],
  );

  const anchorToScreen = useCallback(
    (anchor: DrawingAnchor): ScreenPoint | null => {
      const bridge = apiRef.current;
      const adapter = buildAdapter();
      if (!bridge || !adapter) return null;
      const x = projectTimeToX(anchor.time, barsRef.current, adapter);
      const y = bridge.candles.priceToCoordinate(Number(anchor.price));
      if (x === null || y === null) return null;
      return { x, y };
    },
    [apiRef, buildAdapter],
  );

  const commitDrawing = useCallback(
    async (tool: DrawingToolId, anchors: readonly DrawingAnchor[]) => {
      const def = getToolDefinition(tool);
      setDraft(null);
      freehandRef.current = null;
      onToolComplete();
      const created = await onCreateDrawing({
        product_id: symbol,
        interval: null,
        tool,
        anchors,
        style: def.defaultStyle,
        label: def.supportsLabel ? def.label : null,
      });
      if (created) {
        onSelectId(created.id);
        if (def.supportsLabel) {
          onRequestAnnotationEdit(created.id);
        }
      }
    },
    [onCreateDrawing, onRequestAnnotationEdit, onSelectId, onToolComplete, symbol],
  );

  useEffect(() => {
    const primitive = apiRef.current?.primitive;
    if (!primitive) return;
    primitive.setState({
      bars,
      drawings,
      draft: activeDraft,
      selectedId,
      hoveredId,
      eraserActive: activeToolId === "cursor_eraser",
    });
  }, [activeDraft, activeToolId, apiRef, bars, drawings, hoveredId, selectedId]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const localPt = (event: PointerEvent | MouseEvent): ScreenPoint => {
      const rect = el.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    };

    const findHit = (pt: ScreenPoint): ChartDrawing | null => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      for (const d of drawingsRef.current) {
        if (hitTestDrawing(d, pt.x, pt.y, anchorToScreen, w, h)) return d;
      }
      return null;
    };

    const onPointerDown = (event: PointerEvent) => {
      const bridge = apiRef.current;
      if (!bridge || event.button !== 0) return;
      const pt = localPt(event);
      const toolId = activeToolRef.current;

      if (toolId === "cursor_eraser") {
        const hit = findHit(pt);
        if (hit && !hit.locked) {
          if (selectedIdRef.current === hit.id) onSelectId(null);
          void onDeleteDrawing(hit.id);
        }
        return;
      }

      if (isCursorTool(toolId)) {
        const selected = drawingsRef.current.find((d) => d.id === selectedIdRef.current) ?? null;
        if (selected && !selected.locked) {
          const anchorIdx = hitTestAnchor(selected.anchors, pt.x, pt.y, anchorToScreen);
          if (anchorIdx !== null) {
            const origPts = selected.anchors
              .map(anchorToScreen)
              .filter((p): p is ScreenPoint => p !== null);
            if (origPts.length === selected.anchors.length) {
              bridge.chart.applyOptions({ handleScroll: false });
              dragRef.current = {
                drawingId: selected.id,
                anchorIndex: anchorIdx,
                startPoint: pt,
                origAnchors: selected.anchors,
                origPoints: origPts,
              };
              return;
            }
          }
        }

        const hit = findHit(pt);
        onSelectId(hit ? hit.id : null);
        if (hit && !hit.locked) {
          const origPts = hit.anchors
            .map(anchorToScreen)
            .filter((p): p is ScreenPoint => p !== null);
          if (origPts.length === hit.anchors.length) {
            bridge.chart.applyOptions({ handleScroll: false });
            dragRef.current = {
              drawingId: hit.id,
              anchorIndex: null,
              startPoint: pt,
              origAnchors: hit.anchors,
              origPoints: origPts,
            };
          }
        }
        return;
      }

      const anchor = screenToAnchor(pt);
      if (!anchor) return;
      const def = getToolDefinition(toolId);

      if (def.anchorRule.kind === "freehand") {
        bridge.chart.applyOptions({ handleScroll: false });
        freehandRef.current = {
          tool: toolId,
          anchors: [anchor],
          lastPt: pt,
        };
        setDraft({ tool: toolId, anchors: [anchor], style: def.defaultStyle, label: null });
        return;
      }

      if (def.anchorRule.kind === "fixed") {
        if (def.anchorRule.count === 1) {
          void commitDrawing(toolId, [anchor]);
          return;
        }
        const current = draftRef.current;
        if (!current || current.tool !== toolId) {
          setDraft({
            tool: toolId,
            anchors: [anchor, anchor],
            style: def.defaultStyle,
            label: null,
          });
          return;
        }
        const lockedAnchors = [...current.anchors.slice(0, -1), anchor];
        if (lockedAnchors.length >= def.anchorRule.count) {
          void commitDrawing(toolId, lockedAnchors.slice(0, def.anchorRule.count));
        } else {
          setDraft({
            ...current,
            anchors: [...lockedAnchors, anchor],
          });
        }
      }
    };

    const onPointerMove = (event: PointerEvent) => {
      const bridge = apiRef.current;
      if (!bridge) return;
      const pt = localPt(event);
      const toolId = activeToolRef.current;

      const drag = dragRef.current;
      if (drag) {
        const dx = pt.x - drag.startPoint.x;
        const dy = pt.y - drag.startPoint.y;
        const nextAnchors = drag.origAnchors.map((orig, idx) => {
          if (drag.anchorIndex !== null && drag.anchorIndex !== idx) return orig;
          const basePt = drag.origPoints[idx];
          if (!basePt) return orig;
          return screenToAnchor({ x: basePt.x + dx, y: basePt.y + dy }) ?? orig;
        });
        bridge.primitive.setState({
          bars: barsRef.current,
          drawings: drawingsRef.current.map((d) =>
            d.id === drag.drawingId ? { ...d, anchors: nextAnchors } : d,
          ),
          draft: null,
          selectedId: drag.drawingId,
          hoveredId: null,
          eraserActive: false,
        });
        dragRef.current = {
          ...drag,
          origAnchors: nextAnchors,
          startPoint: pt,
          origPoints: nextAnchors
            .map(anchorToScreen)
            .filter((p): p is ScreenPoint => p !== null),
        };
        return;
      }

      const freehand = freehandRef.current;
      if (freehand) {
        if (
          Math.hypot(pt.x - freehand.lastPt.x, pt.y - freehand.lastPt.y) >= 4 &&
          freehand.anchors.length < MAX_FREEHAND_POINTS
        ) {
          const nextAnchor = screenToAnchor(pt);
          if (nextAnchor) {
            freehand.anchors.push(nextAnchor);
            freehandRef.current = { ...freehand, lastPt: pt };
            const def = getToolDefinition(freehand.tool);
            setDraft({
              tool: freehand.tool,
              anchors: [...freehand.anchors],
              style: def.defaultStyle,
              label: null,
            });
          }
        }
        return;
      }

      const current = draftRef.current;
      if (current && current.tool === toolId && current.anchors.length >= 2) {
        const preview = screenToAnchor(pt);
        if (preview) {
          setDraft({
            ...current,
            anchors: [...current.anchors.slice(0, -1), preview],
          });
        }
      }

      if (isCursorTool(toolId)) {
        const hit = findHit(pt);
        setHoveredId(hit ? hit.id : null);
      }
    };

    const onPointerUp = () => {
      const bridge = apiRef.current;
      const drag = dragRef.current;
      if (drag) {
        dragRef.current = null;
        bridge?.chart.applyOptions({ handleScroll: true });
        void onUpdateDrawing(drag.drawingId, { anchors: drag.origAnchors });
        return;
      }

      const freehand = freehandRef.current;
      if (freehand) {
        bridge?.chart.applyOptions({ handleScroll: true });
        const anchors = [...freehand.anchors];
        const tool = freehand.tool;
        freehandRef.current = null;
        if (anchors.length >= 1) {
          void commitDrawing(tool, anchors);
        } else {
          setDraft(null);
        }
      }
    };

    el.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);

    return () => {
      el.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, [
    anchorToScreen,
    apiRef,
    commitDrawing,
    containerRef,
    onDeleteDrawing,
    onSelectId,
    onUpdateDrawing,
    screenToAnchor,
  ]);

  return { draft: activeDraft, hoveredId, cancelDraft };
}
