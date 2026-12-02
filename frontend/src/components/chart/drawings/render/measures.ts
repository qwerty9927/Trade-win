import { drawBadge, strokePolyline } from "@/components/chart/drawings/render/canvas";
import type { DrawingFrame, ToolRenderers } from "@/components/chart/drawings/render/types";
import { type ScreenPoint, computeAnchoredVwap } from "@/lib/drawings/geometry";

type MeasureTool = "anchored_vwap" | "price_range" | "date_range" | "date_and_price_range";

function drawAnchoredVwap({ ctx, item, pts, bars, priceToY, timeToX, strokeColor }: DrawingFrame) {
  const p0 = pts[0];
  const a0 = item.anchors[0];
  if (!a0) return;
  const vwap = computeAnchoredVwap(bars, a0.time);
  const linePts: ScreenPoint[] = [];
  for (const v of vwap) {
    const vx = timeToX(v.time);
    const vy = priceToY(v.value);
    if (vx !== null && vy !== null) linePts.push({ x: vx, y: vy });
  }
  if (linePts.length >= 2) {
    strokePolyline(ctx, linePts);
  } else {
    ctx.beginPath();
    ctx.arc(p0.x, p0.y, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  drawBadge(ctx, "AVWAP", p0.x + 8, p0.y - 12, strokeColor);
}

function drawRange({ ctx, item, pts, strokeColor, fillColor }: DrawingFrame) {
  const [p0, p1] = pts;
  const [a0, a1] = item.anchors;
  if (!p1 || !a0 || !a1) return;
  const x = Math.min(p0.x, p1.x);
  const y = Math.min(p0.y, p1.y);
  const w = Math.abs(p1.x - p0.x);
  const h = Math.abs(p1.y - p0.y);
  ctx.fillStyle = fillColor;
  ctx.fillRect(x, y, w, h);
  ctx.strokeRect(x, y, w, h);
  const dp = Number(a1.price) - Number(a0.price);
  const pct = Number(a0.price) !== 0 ? (dp / Number(a0.price)) * 100 : 0;
  const mins = Math.round(Math.abs(a1.time - a0.time) / 60);
  const summary =
    item.tool === "date_range"
      ? `${mins}m`
      : item.tool === "price_range"
        ? `${dp >= 0 ? "+" : ""}${dp.toFixed(2)} (${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%)`
        : `${dp >= 0 ? "+" : ""}${dp.toFixed(2)} · ${mins}m`;
  drawBadge(ctx, summary, x + 6, y + h / 2, strokeColor);
}

export const MEASURE_RENDERERS: ToolRenderers<MeasureTool> = {
  anchored_vwap: drawAnchoredVwap,
  price_range: drawRange,
  date_range: drawRange,
  date_and_price_range: drawRange,
};
