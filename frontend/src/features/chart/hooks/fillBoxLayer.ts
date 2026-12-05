"use client";

import type { ISeriesApi } from "lightweight-charts";
import { type RefObject, useEffect, useRef } from "react";

import { DrawingPrimitive } from "@/features/drawings";
import type { FillBox } from "@/features/pnl";
import type { ChartBar } from "@/lib/market/candles";

interface SeriesHolder {
  readonly candles: ISeriesApi<"Candlestick">;
}

/**
 * Paints each recorded fill's Long/Short box with its own `DrawingPrimitive`, so the box
 * reuses the position renderer, is sized at the fill's quantity, and is never selectable.
 */
export function useFillBoxLayer(
  apiRef: RefObject<SeriesHolder | null>,
  boxes: readonly FillBox[],
  bars: readonly ChartBar[],
): void {
  const attachedRef = useRef<ReadonlyMap<string, DrawingPrimitive>>(new Map());

  useEffect(() => {
    const candles = apiRef.current?.candles;
    if (!candles) return;
    const previous = attachedRef.current;
    const next = new Map(
      boxes.map((box) => [box.drawing.id, previous.get(box.drawing.id) ?? attach(candles)] as const),
    );
    previous.forEach((primitive, id) => {
      if (!next.has(id)) candles.detachPrimitive(primitive);
    });
    boxes.forEach((box) => next.get(box.drawing.id)?.setState(renderState(box, bars)));
    attachedRef.current = next;
  }, [apiRef, boxes, bars]);

  useEffect(
    () => () => {
      const candles = apiRef.current?.candles;
      // On unmount the chart may already be gone; its series then holds nothing to detach.
      if (candles) attachedRef.current.forEach((primitive) => candles.detachPrimitive(primitive));
      attachedRef.current = new Map();
    },
    [apiRef],
  );
}

function attach(candles: ISeriesApi<"Candlestick">): DrawingPrimitive {
  const primitive = new DrawingPrimitive();
  candles.attachPrimitive(primitive);
  return primitive;
}

function renderState(box: FillBox, bars: readonly ChartBar[]) {
  return {
    bars,
    drawings: [box.drawing],
    draft: null,
    selectedId: null,
    hoveredId: null,
    eraserActive: false,
    positionAccount: box.account,
  };
}
