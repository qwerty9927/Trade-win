import { ANNOTATION_RENDERERS } from "@/features/drawings/render/annotations";
import { dashFor } from "@/features/drawings/render/canvas";
import { FIBONACCI_RENDERERS } from "@/features/drawings/render/fibonacci";
import { LINE_RENDERERS } from "@/features/drawings/render/lines";
import { MEASURE_RENDERERS } from "@/features/drawings/render/measures";
import { POSITION_RENDERERS } from "@/features/drawings/render/positions";
import { SHAPE_RENDERERS } from "@/features/drawings/render/shapes";
import type { DrawingToolId } from "@/features/drawings/types/drawing";
import type { RenderableDrawing, ToolRenderers } from "@/features/drawings/types/render";
import type { ScreenPoint } from "@/features/drawings/utils/geometry";
import {
  DEFAULT_POSITION_ACCOUNT,
  type PositionAccount,
} from "@/features/drawings/utils/positionMath";
import type { ChartBar } from "@/lib/market/candles";
import { withAlpha } from "@/lib/utils/color";

/** One renderer per drawing tool; the type check fails if a tool has none. */
const TOOL_RENDERERS: ToolRenderers<DrawingToolId> = {
  ...LINE_RENDERERS,
  ...FIBONACCI_RENDERERS,
  ...POSITION_RENDERERS,
  ...MEASURE_RENDERERS,
  ...SHAPE_RENDERERS,
  ...ANNOTATION_RENDERERS,
};

export function renderOneDrawing(
  ctx: CanvasRenderingContext2D,
  item: RenderableDrawing,
  pts: readonly ScreenPoint[],
  bars: readonly ChartBar[],
  priceToY: (price: number) => number | null,
  timeToX: (time: number) => number | null,
  width: number,
  height: number,
  isSelected: boolean,
  isEraseHover: boolean,
  positionAccount: PositionAccount = DEFAULT_POSITION_ACCOUNT,
) {
  if (pts.length === 0) return;

  const strokeColor = isEraseHover ? "#d93a40" : item.style.color;
  const fillColor = withAlpha(
    item.style.fill_color ?? item.style.color,
    item.style.fill_opacity ?? 0.14,
  );

  ctx.save();
  ctx.strokeStyle = strokeColor;
  ctx.fillStyle = strokeColor;
  ctx.lineWidth = isEraseHover ? item.style.line_width + 1 : item.style.line_width;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.setLineDash(dashFor(item.style.line_style));

  TOOL_RENDERERS[item.tool]({
    ctx,
    item,
    pts,
    bars,
    priceToY,
    timeToX,
    width,
    height,
    strokeColor,
    fillColor,
    positionAccount,
  });

  if (isSelected) drawSelectionHandles(ctx, pts, strokeColor);

  ctx.restore();
}

function drawSelectionHandles(
  ctx: CanvasRenderingContext2D,
  pts: readonly ScreenPoint[],
  strokeColor: string,
) {
  ctx.setLineDash([]);
  for (const pt of pts) {
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
}
