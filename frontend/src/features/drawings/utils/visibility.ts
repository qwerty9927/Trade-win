import type { ChartDrawing } from "@/features/drawings/types/drawing";

export interface DrawingVisibilitySummary {
  readonly total: number;
  readonly visibleCount: number;
  readonly hiddenCount: number;
  readonly allHidden: boolean;
  readonly someHidden: boolean;
}

/** Summarizes visibility counts for a single product's drawings list. */
export function summarizeDrawingVisibility(
  drawings: readonly Pick<ChartDrawing, "visible">[],
): DrawingVisibilitySummary {
  const total = drawings.length;
  let hiddenCount = 0;
  for (const drawing of drawings) {
    if (!drawing.visible) hiddenCount += 1;
  }
  const visibleCount = total - hiddenCount;
  return {
    total,
    visibleCount,
    hiddenCount,
    allHidden: total > 0 && hiddenCount === total,
    someHidden: hiddenCount > 0 && hiddenCount < total,
  };
}

/** Formats a concise secondary summary for a drawing row (label or first anchor price). */
export function formatDrawingRowDetail(drawing: ChartDrawing): string {
  if (drawing.label && drawing.label.trim().length > 0) {
    return drawing.label.trim();
  }
  const firstAnchor = drawing.anchors[0];
  return firstAnchor ? firstAnchor.price : "";
}
