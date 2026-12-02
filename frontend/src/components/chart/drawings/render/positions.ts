import { drawBadge } from "@/components/chart/drawings/render/canvas";
import type { DrawingFrame, ToolRenderers } from "@/components/chart/drawings/render/types";
import { computePositionMetrics } from "@/lib/drawings/geometry";

type PositionTool = "long_position" | "short_position";

function drawPosition({ ctx, item, pts, priceToY }: DrawingFrame) {
  const [p0, p1] = pts;
  const [a0, a1] = item.anchors;
  if (!p1 || !a0 || !a1) return;
  const isShort = item.tool === "short_position";
  const metrics = computePositionMetrics(isShort, Number(a0.price), Number(a1.price));
  const yEntry = priceToY(metrics.entry);
  const yTarget = priceToY(metrics.target);
  const yStop = priceToY(metrics.stop);
  if (yEntry === null || yTarget === null || yStop === null) return;
  const leftX = Math.min(p0.x, p1.x);
  const boxW = Math.max(Math.abs(p1.x - p0.x), 80);

  ctx.fillStyle = "rgba(15, 157, 132, 0.22)";
  ctx.fillRect(leftX, Math.min(yEntry, yTarget), boxW, Math.abs(yTarget - yEntry));
  ctx.fillStyle = "rgba(217, 58, 64, 0.22)";
  ctx.fillRect(leftX, Math.min(yEntry, yStop), boxW, Math.abs(yStop - yEntry));

  ctx.strokeStyle = isShort ? "#d93a40" : "#0f9d84";
  ctx.beginPath();
  ctx.moveTo(leftX, yEntry);
  ctx.lineTo(leftX + boxW, yEntry);
  ctx.stroke();

  drawBadge(
    ctx,
    `${isShort ? "Short" : "Long"} R:R ${metrics.rrRatio.toFixed(2)} (${metrics.rewardPct.toFixed(1)}%)`,
    leftX + 6,
    yEntry - 14,
    isShort ? "#d93a40" : "#0f9d84",
  );
}

export const POSITION_RENDERERS: ToolRenderers<PositionTool> = {
  long_position: drawPosition,
  short_position: drawPosition,
};
