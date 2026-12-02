import type { ITimeScaleApi, Time, UTCTimestamp } from "lightweight-charts";

import type { TimeCoordAdapter } from "@/features/drawings/utils/geometry";

/** Wraps a chart time scale in the plain adapter the drawing geometry helpers expect. */
export function createTimeCoordAdapter(timeScale: ITimeScaleApi<Time>): TimeCoordAdapter {
  return {
    timeToX: (time) => timeScale.timeToCoordinate(time as UTCTimestamp),
    xToTime: (x) => {
      const t = timeScale.coordinateToTime(x);
      return typeof t === "number" ? t : null;
    },
    logicalToX: (logical) => timeScale.logicalToCoordinate(logical as never),
    xToLogical: (x) => timeScale.coordinateToLogical(x),
  };
}
