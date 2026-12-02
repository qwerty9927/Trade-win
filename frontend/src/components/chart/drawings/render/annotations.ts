import { drawBadge, strokePolyline } from "@/components/chart/drawings/render/canvas";
import type { DrawingFrame, ToolRenderers } from "@/components/chart/drawings/render/types";
import { getToolDefinition } from "@/lib/drawings/catalog";

type AnnotationTool = "text" | "callout" | "price_label";

function drawAnnotation({ ctx, item, pts, strokeColor }: DrawingFrame) {
  const [p0, p1] = pts;
  const def = getToolDefinition(item.tool);
  const text = item.label || def.label;
  if (p1) strokePolyline(ctx, [p0, p1]);
  const badgePt = p1 ?? p0;
  drawBadge(ctx, text, badgePt.x + 6, badgePt.y, strokeColor);
}

export const ANNOTATION_RENDERERS: ToolRenderers<AnnotationTool> = {
  text: drawAnnotation,
  callout: drawAnnotation,
  price_label: drawAnnotation,
};
