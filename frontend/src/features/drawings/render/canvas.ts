import type { DrawingLineStyle } from "@/features/drawings/types/drawing";
import type { ScreenPoint } from "@/features/drawings/utils/geometry";

export function dashFor(style: DrawingLineStyle): number[] {
  if (style === "dashed") return [6, 4];
  if (style === "dotted") return [2, 3];
  return [];
}

export function drawBadge(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  bgColor: string,
  textColor = "#ffffff",
) {
  ctx.save();
  ctx.font = "11px Inter, system-ui, sans-serif";
  const metrics = ctx.measureText(text);
  const padX = 6;
  const w = metrics.width + padX * 2;
  const h = 20;
  const clampedX = Math.max(4, x);
  const clampedY = Math.max(h / 2 + 4, y);
  ctx.fillStyle = bgColor;
  ctx.beginPath();
  ctx.roundRect(clampedX, clampedY - h / 2, w, h, 4);
  ctx.fill();
  ctx.fillStyle = textColor;
  ctx.textBaseline = "middle";
  ctx.fillText(text, clampedX + padX, clampedY);
  ctx.restore();
}

export function drawArrowHead(
  ctx: CanvasRenderingContext2D,
  from: ScreenPoint,
  to: ScreenPoint,
  size = 9,
) {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  ctx.beginPath();
  ctx.moveTo(to.x, to.y);
  ctx.lineTo(to.x - size * Math.cos(angle - Math.PI / 6), to.y - size * Math.sin(angle - Math.PI / 6));
  ctx.moveTo(to.x, to.y);
  ctx.lineTo(to.x - size * Math.cos(angle + Math.PI / 6), to.y - size * Math.sin(angle + Math.PI / 6));
  ctx.stroke();
}

export function fillPolygon(ctx: CanvasRenderingContext2D, pts: readonly ScreenPoint[], fillStyle: string) {
  if (pts.length < 3) return;
  ctx.save();
  ctx.fillStyle = fillStyle;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function strokePolyline(ctx: CanvasRenderingContext2D, pts: readonly ScreenPoint[], close = false) {
  if (pts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
  if (close) ctx.closePath();
  ctx.stroke();
}
