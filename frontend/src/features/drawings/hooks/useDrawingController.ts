"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { useChartCoordinates } from "@/features/drawings/hooks/useChartCoordinates";
import { createPointerHandlers } from "@/features/drawings/interaction/pointerHandlers";
import type { DraftDrawing } from "@/features/drawings/render/DrawingPrimitive";
import type {
  ChartDrawing,
  CreateDrawingPayload,
  DrawingAnchor,
  DrawingToolId,
  UpdateDrawingPayload,
} from "@/features/drawings/types/drawing";
import type {
  ChartDrawingBridge,
  DragState,
  FreehandState,
} from "@/features/drawings/types/interaction";
import type { PositionAccount } from "@/features/drawings/utils/positionMath";
import { type AnyRailToolId, getToolDefinition } from "@/features/drawings/utils/toolCatalog";
import type { ChartBar } from "@/lib/market/candles";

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
  readonly positionAccount: PositionAccount;
}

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
  positionAccount,
}: UseDrawingControllerArgs) {
  const [draft, setDraft] = useState<DraftDrawing | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const dragRef = useRef<DragState | null>(null);
  const freehandRef = useRef<FreehandState | null>(null);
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
  const { screenToAnchor, anchorToScreen } = useChartCoordinates(apiRef, barsRef, priceIncRef);

  const cancelDraft = useCallback(() => {
    setDraft(null);
    freehandRef.current = null;
    apiRef.current?.chart.applyOptions({ handleScroll: true });
  }, [apiRef]);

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
      positionAccount,
    });
  }, [activeDraft, activeToolId, apiRef, bars, drawings, hoveredId, positionAccount, selectedId]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const { onPointerDown, onPointerMove, onPointerUp } = createPointerHandlers({
      el,
      apiRef,
      refs: {
        drag: dragRef,
        freehand: freehandRef,
        draft: draftRef,
        bars: barsRef,
        drawings: drawingsRef,
        activeTool: activeToolRef,
        selectedId: selectedIdRef,
      },
      screenToAnchor,
      anchorToScreen,
      setDraft,
      setHoveredId,
      commitDrawing,
      onSelectId,
      onDeleteDrawing,
      onUpdateDrawing,
    });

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
