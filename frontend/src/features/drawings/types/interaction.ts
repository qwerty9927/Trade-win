import type { IChartApi, ISeriesApi } from "lightweight-charts";

import type { DrawingPrimitive } from "@/features/drawings/render/DrawingPrimitive";
import type { DrawingAnchor, DrawingToolId } from "@/features/drawings/types/drawing";
import type { ScreenPoint } from "@/features/drawings/utils/geometry";

export interface ChartDrawingBridge {
  readonly chart: IChartApi;
  readonly candles: ISeriesApi<"Candlestick">;
  readonly primitive: DrawingPrimitive;
}

export interface DragState {
  readonly drawingId: string;
  readonly anchorIndex: number | null;
  readonly startPoint: ScreenPoint;
  readonly origAnchors: readonly DrawingAnchor[];
  readonly origPoints: readonly ScreenPoint[];
}

export interface FreehandState {
  readonly tool: DrawingToolId;
  readonly anchors: DrawingAnchor[];
  readonly lastPt: ScreenPoint;
}

export type ScreenToAnchor = (pt: ScreenPoint) => DrawingAnchor | null;
export type AnchorToScreen = (anchor: DrawingAnchor) => ScreenPoint | null;
