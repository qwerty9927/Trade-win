import { ANNOTATION_RENDERERS } from "@/components/chart/drawings/render/annotations";
import { dashFor } from "@/components/chart/drawings/render/canvas";
import { FIBONACCI_RENDERERS } from "@/components/chart/drawings/render/fibonacci";
import { LINE_RENDERERS } from "@/components/chart/drawings/render/lines";
import { MEASURE_RENDERERS } from "@/components/chart/drawings/render/measures";
import { POSITION_RENDERERS } from "@/components/chart/drawings/render/positions";
import { SHAPE_RENDERERS } from "@/components/chart/drawings/render/shapes";
import type { RenderableDrawing, ToolRenderers } from "@/components/chart/drawings/render/types";
import { withAlpha } from "@/components/chart/price-chart/chartTheme";
import type { DrawingToolId } from "@/lib/api/types";
import type { ScreenPoint } from "@/lib/drawings/geometry";
import type { ChartBar } from "@/lib/market/candles";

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
