import {
  drawArrowHead,
  fillPolygon,
  strokePolyline,
} from "@/components/chart/drawings/render/canvas";
import type { DrawingFrame, ToolRenderers } from "@/components/chart/drawings/render/types";

type ShapeTool =
  | "rectangle"
  | "circle"
  | "triangle"
  | "arrow"
  | "arrow_mark_up"
  | "arrow_mark_down"
  | "brush"
  | "highlighter";

function drawRectangle({ ctx, pts, fillColor }: DrawingFrame) {
  const [p0, p1] = pts;
  if (!p1) return;
  const x = Math.min(p0.x, p1.x);
  const y = Math.min(p0.y, p1.y);
  const w = Math.abs(p1.x - p0.x);
  const h = Math.abs(p1.y - p0.y);
  ctx.fillStyle = fillColor;
  ctx.fillRect(x, y, w, h);
  ctx.strokeRect(x, y, w, h);
}

function drawCircle({ ctx, pts, fillColor }: DrawingFrame) {
  const [p0, p1] = pts;
  if (!p1) return;
  const r = Math.max(Math.hypot(p1.x - p0.x, p1.y - p0.y), 4);
  ctx.beginPath();
  ctx.arc(p0.x, p0.y, r, 0, Math.PI * 2);
  ctx.fillStyle = fillColor;
  ctx.fill();
  ctx.stroke();
}

function drawTriangle({ ctx, pts, fillColor }: DrawingFrame) {
  if (pts.length >= 3) {
    fillPolygon(ctx, pts, fillColor);
    strokePolyline(ctx, pts, true);
  } else {
    strokePolyline(ctx, pts);
  }
}

function drawArrow({ ctx, pts }: DrawingFrame) {
  const [p0, p1] = pts;
  if (!p1) return;
  strokePolyline(ctx, [p0, p1]);
  drawArrowHead(ctx, p0, p1, 9);
}

function drawArrowMark({ ctx, item, pts }: DrawingFrame) {
  const p0 = pts[0];
  const dir = item.tool === "arrow_mark_up" ? -1 : 1;
  const tail = { x: p0.x, y: p0.y - dir * 18 };
  strokePolyline(ctx, [tail, p0]);
  drawArrowHead(ctx, tail, p0, 8);
}

function drawBrush({ ctx, pts }: DrawingFrame) {
  strokePolyline(ctx, pts);
}

function drawHighlighter({ ctx, item, pts }: DrawingFrame) {
  ctx.save();
  ctx.globalAlpha = item.style.fill_opacity ?? 0.3;
  strokePolyline(ctx, pts);
  ctx.restore();
}

export const SHAPE_RENDERERS: ToolRenderers<ShapeTool> = {
  rectangle: drawRectangle,
  circle: drawCircle,
  triangle: drawTriangle,
  arrow: drawArrow,
  arrow_mark_up: drawArrowMark,
  arrow_mark_down: drawArrowMark,
  brush: drawBrush,
  highlighter: drawHighlighter,
};
