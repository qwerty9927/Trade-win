import { drawBadge } from "@/features/drawings/render/canvas";
import type { DrawingFrame, ToolRenderers } from "@/features/drawings/types/render";
import { POSITION_MIN_BOX_WIDTH } from "@/features/drawings/utils/geometry";
import { formatPositionLabels } from "@/features/drawings/utils/positionLabels";
import {
  type PositionSide,
  computePositionPlan,
  resolvePositionLevels,
} from "@/features/drawings/utils/positionMath";

type PositionTool = "long_position" | "short_position";

const PROFIT_COLOR = "#0f9d84";
const LOSS_COLOR = "#d93a40";
const PROFIT_FILL = "rgba(15, 157, 132, 0.22)";
const LOSS_FILL = "rgba(217, 58, 64, 0.22)";
const BADGE_INSET_X = 6;
const BADGE_OFFSET_Y = 13;

/**
 * Draws the target (profit) and stop (loss) zones from `[entry, target, stop]` anchors,
 * with badges for the side, R:R, quantity and net P&L sized from the account settings.
 */
function drawPosition({ ctx, item, pts, priceToY, positionAccount }: DrawingFrame) {
  const [p0, p1] = pts;
  if (!p0 || !p1) return;

  const side: PositionSide = item.tool === "short_position" ? "short" : "long";
  const levels = resolvePositionLevels(
    side,
    item.anchors.map((anchor) => Number(anchor.price)),
  );
  if (!levels) return;
  const yEntry = priceToY(levels.entry);
  const yTarget = priceToY(levels.target);
  const yStop = priceToY(levels.stop);
  if (yEntry === null || yTarget === null || yStop === null) return;

  const plan = computePositionPlan(side, levels, positionAccount);
  const labels = formatPositionLabels(plan);
  const leftX = Math.min(p0.x, p1.x);
  const boxW = Math.max(Math.abs(p1.x - p0.x), POSITION_MIN_BOX_WIDTH);

  ctx.fillStyle = PROFIT_FILL;
  ctx.fillRect(leftX, Math.min(yEntry, yTarget), boxW, Math.abs(yTarget - yEntry));
  ctx.fillStyle = LOSS_FILL;
  ctx.fillRect(leftX, Math.min(yEntry, yStop), boxW, Math.abs(yStop - yEntry));

  const sideColor = side === "short" ? LOSS_COLOR : PROFIT_COLOR;
  ctx.strokeStyle = sideColor;
  ctx.beginPath();
  ctx.moveTo(leftX, yEntry);
  ctx.lineTo(leftX + boxW, yEntry);
  ctx.stroke();

  const badgeX = leftX + BADGE_INSET_X;
  drawBadge(ctx, labels.target, badgeX, outsideOf(yTarget, yEntry), PROFIT_COLOR);
  drawBadge(ctx, labels.stop, badgeX, outsideOf(yStop, yEntry), LOSS_COLOR);
  drawBadge(ctx, labels.entry, badgeX, yEntry, plan.problem ? LOSS_COLOR : sideColor);
}

/** Places a level's badge just beyond its line, on the side away from the entry. */
function outsideOf(yLevel: number, yEntry: number): number {
  return yLevel <= yEntry ? yLevel - BADGE_OFFSET_Y : yLevel + BADGE_OFFSET_Y;
}

export const POSITION_RENDERERS: ToolRenderers<PositionTool> = {
  long_position: drawPosition,
  short_position: drawPosition,
};
