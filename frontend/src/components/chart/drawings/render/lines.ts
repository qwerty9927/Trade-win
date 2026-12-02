import { drawBadge, fillPolygon, strokePolyline } from "@/components/chart/drawings/render/canvas";
import type { DrawingFrame, ToolRenderers } from "@/components/chart/drawings/render/types";

type LineTool =
  | "horizontal_line"
  | "horizontal_ray"
  | "vertical_line"
  | "trendline"
  | "ray"
  | "extended_line"
  | "parallel_channel";

function drawHorizontalLine({ ctx, item, pts, width, strokeColor }: DrawingFrame) {
  const p0 = pts[0];
  ctx.beginPath();
  ctx.moveTo(0, p0.y);
  ctx.lineTo(width, p0.y);
  ctx.stroke();
  if (item.label) drawBadge(ctx, item.label, 12, p0.y - 14, strokeColor);
}

function drawHorizontalRay({ ctx, pts, width }: DrawingFrame) {
  const p0 = pts[0];
  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  ctx.lineTo(width, p0.y);
  ctx.stroke();
}

function drawVerticalLine({ ctx, pts, height }: DrawingFrame) {
  const p0 = pts[0];
  ctx.beginPath();
  ctx.moveTo(p0.x, 0);
  ctx.lineTo(p0.x, height);
  ctx.stroke();
}

function drawTrendline({ ctx, pts }: DrawingFrame) {
  const [p0, p1] = pts;
  if (!p1) return;
  strokePolyline(ctx, [p0, p1]);
}

function drawRayOrExtendedLine({ ctx, item, pts, width, height }: DrawingFrame) {
  const [p0, p1] = pts;
  if (!p1) return;
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const len = Math.hypot(dx, dy);
  if (len > 0) {
    const scale = (width + height) / len;
    ctx.beginPath();
    if (item.tool === "extended_line") {
      ctx.moveTo(p0.x - dx * scale, p0.y - dy * scale);
    } else {
      ctx.moveTo(p0.x, p0.y);
    }
    ctx.lineTo(p0.x + dx * scale, p0.y + dy * scale);
    ctx.stroke();
  }
}

function drawParallelChannel({ ctx, pts, fillColor }: DrawingFrame) {
  const [p0, p1, p2] = pts;
  if (!p1) return;
  strokePolyline(ctx, [p0, p1]);
  if (p2) {
    const dy = p2.y - (p0.y + p1.y) / 2;
    const q0 = { x: p0.x, y: p0.y + dy };
    const q1 = { x: p1.x, y: p1.y + dy };
    fillPolygon(ctx, [p0, p1, q1, q0], fillColor);
    strokePolyline(ctx, [q0, q1]);
    ctx.save();
    ctx.setLineDash([4, 4]);
    strokePolyline(ctx, [
      { x: (p0.x + q0.x) / 2, y: (p0.y + q0.y) / 2 },
      { x: (p1.x + q1.x) / 2, y: (p1.y + q1.y) / 2 },
    ]);
    ctx.restore();
  }
}

export const LINE_RENDERERS: ToolRenderers<LineTool> = {
  horizontal_line: drawHorizontalLine,
  horizontal_ray: drawHorizontalRay,
  vertical_line: drawVerticalLine,
  trendline: drawTrendline,
  ray: drawRayOrExtendedLine,
  extended_line: drawRayOrExtendedLine,
  parallel_channel: drawParallelChannel,
};
