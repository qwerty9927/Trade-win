"use client";

import { type RefObject, useCallback } from "react";

import { createTimeCoordAdapter } from "@/features/drawings/render/timeCoordAdapter";
import type { DrawingAnchor } from "@/features/drawings/types/drawing";
import type {
  AnchorToScreen,
  ChartDrawingBridge,
  ScreenToAnchor,
} from "@/features/drawings/types/interaction";
import { type ScreenPoint, projectTimeToX, projectXToTime } from "@/features/drawings/utils/geometry";
import type { ChartBar } from "@/lib/market/candles";
import { decimalsFor } from "@/lib/utils/format";

/** Converts between pane pixels and stored drawing anchors (time, price string). */
export function useChartCoordinates(
  apiRef: RefObject<ChartDrawingBridge | null>,
  barsRef: RefObject<readonly ChartBar[]>,
  priceIncRef: RefObject<string>,
): { screenToAnchor: ScreenToAnchor; anchorToScreen: AnchorToScreen } {
  const screenToAnchor = useCallback(
    (pt: ScreenPoint): DrawingAnchor | null => {
      const bridge = apiRef.current;
      if (!bridge) return null;
      const adapter = createTimeCoordAdapter(bridge.chart.timeScale());
      const time = projectXToTime(pt.x, barsRef.current, adapter);
      const price = bridge.candles.coordinateToPrice(pt.y);
      if (time === null || price === null || !Number.isFinite(price) || price < 0) return null;
      const precision = Math.min(8, Math.max(2, decimalsFor(priceIncRef.current)));
      return { time, price: price.toFixed(precision) };
    },
    [apiRef, barsRef, priceIncRef],
  );

  const anchorToScreen = useCallback(
    (anchor: DrawingAnchor): ScreenPoint | null => {
      const bridge = apiRef.current;
      if (!bridge) return null;
      const adapter = createTimeCoordAdapter(bridge.chart.timeScale());
      const x = projectTimeToX(anchor.time, barsRef.current, adapter);
      const y = bridge.candles.priceToCoordinate(Number(anchor.price));
      if (x === null || y === null) return null;
      return { x, y };
    },
    [apiRef, barsRef],
  );

  return { screenToAnchor, anchorToScreen };
}
