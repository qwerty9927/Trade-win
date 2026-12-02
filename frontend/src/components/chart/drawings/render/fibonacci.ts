import { strokePolyline } from "@/components/chart/drawings/render/canvas";
import type { DrawingFrame, ToolRenderers } from "@/components/chart/drawings/render/types";
import { FIB_LEVELS } from "@/lib/drawings/geometry";

type FibonacciTool = "fib_retracement" | "trend_based_fib_extension";

function drawFibLevels({ ctx, item, pts, priceToY, strokeColor, fillColor }: DrawingFrame) {
  const [p0, p1] = pts;
  const [a0, a1] = item.anchors;
  if (!p1 || !a0 || !a1) return;
  const leftX = Math.min(p0.x, p1.x);
  const rightX = Math.max(p0.x, p1.x, leftX + 120);
  const price0 = Number(a0.price);
  const price1 = Number(a1.price);
  const diff = price1 - price0;
  ctx.save();
  ctx.font = "10px JetBrains Mono, monospace";
  for (let i = 0; i < FIB_LEVELS.length; i += 1) {
    const lvl = FIB_LEVELS[i];
    const lvlPrice = price1 - diff * lvl;
    const y = priceToY(lvlPrice);
    if (y === null) continue;
    if (i < FIB_LEVELS.length - 1) {
      const nextY = priceToY(price1 - diff * FIB_LEVELS[i + 1]);
      if (nextY !== null) {
        ctx.fillStyle = fillColor;
        ctx.fillRect(leftX, Math.min(y, nextY), rightX - leftX, Math.abs(nextY - y));
      }
    }
    ctx.beginPath();
    ctx.moveTo(leftX, y);
    ctx.lineTo(rightX, y);
    ctx.stroke();
    ctx.fillStyle = strokeColor;
    ctx.fillText(`${lvl} (${lvlPrice.toFixed(2)})`, leftX + 4, y - 4);
  }
  ctx.setLineDash([3, 3]);
  strokePolyline(ctx, pts);
  ctx.restore();
}

export const FIBONACCI_RENDERERS: ToolRenderers<FibonacciTool> = {
  fib_retracement: drawFibLevels,
  trend_based_fib_extension: drawFibLevels,
};
