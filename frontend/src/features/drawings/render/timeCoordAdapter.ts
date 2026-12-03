import type { ITimeScaleApi, Logical, Time, UTCTimestamp } from "lightweight-charts";

import type { TimeCoordAdapter } from "@/features/drawings/utils/geometry";

/** Wraps a chart time scale in the plain adapter the drawing geometry helpers expect. */
export function createTimeCoordAdapter(timeScale: ITimeScaleApi<Time>): TimeCoordAdapter {
  return {
    timeToX: (time) => timeScale.timeToCoordinate(time as UTCTimestamp),
    xToTime: (x) => {
      const t = timeScale.coordinateToTime(x);
      return typeof t === "number" ? t : null;
    },
    logicalToX: (logical) => logicalToCoordinate(timeScale, logical),
    xToLogical: (x) => timeScale.coordinateToLogical(x),
  };
}

/**
 * lightweight-charts returns 0 for a fractional logical index, which pinned anchors that fall
 * between bars (e.g. drawn on 15m, viewed on 1h) to the pane's left edge. Coordinates are linear
 * in the index, so interpolate between the two whole indexes around it.
 */
function logicalToCoordinate(timeScale: ITimeScaleApi<Time>, logical: number): number | null {
  const base = Math.floor(logical);
  const x0 = timeScale.logicalToCoordinate(base as Logical);
  if (x0 === null || logical === base) return x0;
  const x1 = timeScale.logicalToCoordinate((base + 1) as Logical);
  if (x1 === null) return x0;
  return x0 + (logical - base) * (x1 - x0);
}
