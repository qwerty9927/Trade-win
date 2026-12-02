import type {
  DrawingAnchor,
  DrawingStyle,
  DrawingToolId,
} from "@/lib/api/types";
import type { ScreenPoint } from "@/lib/drawings/geometry";
import type { ChartBar } from "@/lib/market/candles";

/** The fields of a saved drawing or a live draft that rendering needs. */
export interface RenderableDrawing {
  readonly tool: DrawingToolId;
  readonly anchors: readonly DrawingAnchor[];
  readonly style: DrawingStyle;
  readonly label: string | null;
}

/** Everything one tool renderer needs to paint a single drawing. */
export interface DrawingFrame {
  readonly ctx: CanvasRenderingContext2D;
  readonly item: RenderableDrawing;
  readonly pts: readonly ScreenPoint[];
  readonly bars: readonly ChartBar[];
  readonly priceToY: (price: number) => number | null;
  readonly timeToX: (time: number) => number | null;
  readonly width: number;
  readonly height: number;
  readonly strokeColor: string;
  readonly fillColor: string;
}

export type ToolRenderer = (frame: DrawingFrame) => void;

export type ToolRenderers<Tool extends DrawingToolId> = Readonly<Record<Tool, ToolRenderer>>;
