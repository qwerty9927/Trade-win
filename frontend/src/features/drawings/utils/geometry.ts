import type {
  ChartDrawing,
  DrawingAnchor,
  DrawingToolId,
} from "@/features/drawings/types/drawing";
import { resolvePositionLevels } from "@/features/drawings/utils/positionMath";
import type { ChartBar } from "@/lib/market/candles";

/** Narrowest a position box is drawn, so a short time span stays clickable and readable. */
export const POSITION_MIN_BOX_WIDTH = 80;

export interface ScreenPoint {
  readonly x: number;
  readonly y: number;
}

export interface TimeCoordAdapter {
  timeToX: (time: number) => number | null;
  xToTime: (x: number) => number | null;
  logicalToX: (logical: number) => number | null;
  xToLogical: (x: number) => number | null;
}

export const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1] as const;

/** Estimates bar step in seconds from the loaded bars (defaults to 3600s if < 2 bars). */
export function estimateBarStepSeconds(bars: readonly ChartBar[]): number {
  if (bars.length < 2) return 3600;
  const lastStep = bars[bars.length - 1].time - bars[bars.length - 2].time;
  return lastStep > 0 ? lastStep : 3600;
}

/**
 * Maps a Unix-second timestamp onto an X coordinate:
 * 1) exact bar match via `timeToX`
 * 2) linear interpolation between surrounding bars (for cross-interval scaling)
 * 3) logical-index extrapolation before first bar or past last candle.
 */
export function projectTimeToX(
  time: number,
  bars: readonly ChartBar[],
  adapter: TimeCoordAdapter,
): number | null {
  if (bars.length === 0) return adapter.timeToX(time);

  const direct = adapter.timeToX(time);
  if (direct !== null) return direct;

  const first = bars[0];
  const last = bars[bars.length - 1];
  const step = estimateBarStepSeconds(bars);

  if (time < first.time) {
    const offset = (time - first.time) / step;
    return adapter.logicalToX(offset);
  }

  if (time > last.time) {
    const offset = (time - last.time) / step;
    return adapter.logicalToX(bars.length - 1 + offset);
  }

  let lo = 0;
  let hi = bars.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (bars[mid].time <= time) lo = mid;
    else hi = mid;
  }

  const left = bars[lo];
  const right = bars[hi];
  const span = right.time - left.time;
  if (span <= 0) return adapter.logicalToX(lo);

  const frac = (time - left.time) / span;
  return adapter.logicalToX(lo + frac);
}

/**
 * Inverse mapping from screen X pixel to integer Unix seconds, supporting
 * in-range bar interpolation and out-of-range logical-index extrapolation.
 */
export function projectXToTime(
  x: number,
  bars: readonly ChartBar[],
  adapter: TimeCoordAdapter,
): number | null {
  const direct = adapter.xToTime(x);
  if (direct !== null) return Math.round(direct);

  if (bars.length === 0) return null;
  const logical = adapter.xToLogical(x);
  if (logical === null) return null;

  const step = estimateBarStepSeconds(bars);
  if (logical <= 0) {
    return Math.round(bars[0].time + logical * step);
  }
  const lastIdx = bars.length - 1;
  if (logical >= lastIdx) {
    return Math.round(bars[lastIdx].time + (logical - lastIdx) * step);
  }

  const baseIdx = Math.floor(logical);
  const nextIdx = Math.min(lastIdx, baseIdx + 1);
  const frac = logical - baseIdx;
  const t0 = bars[baseIdx].time;
  const t1 = bars[nextIdx].time;
  return Math.round(t0 + frac * (t1 - t0));
}

export function distancePointToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export function hitTestAnchor(
  anchors: readonly DrawingAnchor[],
  px: number,
  py: number,
  toPoint: (anchor: DrawingAnchor) => ScreenPoint | null,
  radius = 8,
): number | null {
  for (let i = 0; i < anchors.length; i += 1) {
    const pt = toPoint(anchors[i]);
    if (!pt) continue;
    if (Math.hypot(px - pt.x, py - pt.y) <= radius) return i;
  }
  return null;
}

export function hitTestDrawing(
  drawing: ChartDrawing,
  px: number,
  py: number,
  toPoint: (anchor: DrawingAnchor) => ScreenPoint | null,
  paneWidth: number,
  paneHeight: number,
  tolerance = 7,
): boolean {
  if (!drawing.visible) return false;
  const pts = drawing.anchors
    .map(toPoint)
    .filter((pt): pt is ScreenPoint => pt !== null);
  if (pts.length === 0) return false;

  if (hitTestAnchor(drawing.anchors, px, py, toPoint, tolerance + 2) !== null) {
    return true;
  }

  const tool: DrawingToolId = drawing.tool;
  const p0 = pts[0];
  const p1 = pts[1];

  switch (tool) {
    case "horizontal_line":
      return Math.abs(py - p0.y) <= tolerance;
    case "horizontal_ray":
      return Math.abs(py - p0.y) <= tolerance && px >= p0.x - tolerance;
    case "vertical_line":
      return Math.abs(px - p0.x) <= tolerance;
    case "ray":
      if (!p1) return false;
      return hitTestRay(px, py, p0, p1, paneWidth, paneHeight, tolerance);
    case "extended_line":
      if (!p1) return false;
      return hitTestExtendedLine(px, py, p0, p1, paneWidth, paneHeight, tolerance);
    case "long_position":
    case "short_position":
      return hitTestPositionBox(drawing, px, py, toPoint, tolerance);
    case "rectangle":
    case "price_range":
    case "date_range":
    case "date_and_price_range": {
      if (!p1) return false;
      const minX = Math.min(p0.x, p1.x);
      const maxX = Math.max(p0.x, p1.x);
      const minY = Math.min(p0.y, p1.y);
      const maxY = Math.max(p0.y, p1.y);
      return (
        px >= minX - tolerance &&
        px <= maxX + tolerance &&
        py >= minY - tolerance &&
        py <= maxY + tolerance
      );
    }
    case "circle": {
      if (!p1) return false;
      const r = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      const dist = Math.hypot(px - p0.x, py - p0.y);
      return Math.abs(dist - r) <= tolerance || dist <= r;
    }
    case "text":
    case "price_label":
    case "arrow_mark_up":
    case "arrow_mark_down":
      return Math.abs(px - p0.x) <= 44 && Math.abs(py - p0.y) <= 18;
    default: {
      if (pts.length === 1) {
        return Math.hypot(px - p0.x, py - p0.y) <= tolerance + 8;
      }
      for (let i = 0; i < pts.length - 1; i += 1) {
        if (distancePointToSegment(px, py, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y) <= tolerance) {
          return true;
        }
      }
      if (tool === "triangle") {
        const last = pts[pts.length - 1];
        if (distancePointToSegment(px, py, last.x, last.y, p0.x, p0.y) <= tolerance) {
          return true;
        }
      }
      return false;
    }
  }
}

function hitTestRay(
  px: number,
  py: number,
  p0: ScreenPoint,
  p1: ScreenPoint,
  width: number,
  height: number,
  tolerance: number,
): boolean {
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return Math.hypot(px - p0.x, py - p0.y) <= tolerance;
  const scale = (width + height) / len;
  return distancePointToSegment(px, py, p0.x, p0.y, p0.x + dx * scale, p0.y + dy * scale) <= tolerance;
}

function hitTestExtendedLine(
  px: number,
  py: number,
  p0: ScreenPoint,
  p1: ScreenPoint,
  width: number,
  height: number,
  tolerance: number,
): boolean {
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return Math.hypot(px - p0.x, py - p0.y) <= tolerance;
  const scale = (width + height) / len;
  return (
    distancePointToSegment(
      px,
      py,
      p0.x - dx * scale,
      p0.y - dy * scale,
      p0.x + dx * scale,
      p0.y + dy * scale,
    ) <= tolerance
  );
}

export interface VwapPoint {
  readonly time: number;
  readonly value: number;
}

/** Computes cumulative Anchored VWAP from `startTime` forward across `bars`. */
export function computeAnchoredVwap(
  bars: readonly ChartBar[],
  startTime: number,
): VwapPoint[] {
  let cumPV = 0;
  let cumV = 0;
  const points: VwapPoint[] = [];
  for (const bar of bars) {
    if (bar.time < startTime) continue;
    const typical = (bar.high + bar.low + bar.close) / 3;
    const vol = Math.max(bar.volume, 0);
    cumPV += typical * vol;
    cumV += vol;
    points.push({
      time: bar.time,
      value: cumV > 0 ? cumPV / cumV : typical,
    });
  }
  return points;
}

/** True when the point falls inside a Long/Short Position's target and stop zones. */
function hitTestPositionBox(
  drawing: ChartDrawing,
  px: number,
  py: number,
  toPoint: (anchor: DrawingAnchor) => ScreenPoint | null,
  tolerance: number,
): boolean {
  const [a0, a1] = drawing.anchors;
  const p0 = a0 ? toPoint(a0) : null;
  const p1 = a1 ? toPoint(a1) : null;
  if (!a0 || !p0 || !p1) return false;

  const side = drawing.tool === "short_position" ? "short" : "long";
  const levels = resolvePositionLevels(
    side,
    drawing.anchors.map((anchor) => Number(anchor.price)),
  );
  if (!levels) return false;
  const ys = [levels.target, levels.stop]
    .map((price) => toPoint({ time: a0.time, price: String(price) })?.y)
    .filter((y): y is number => y !== undefined);
  if (ys.length !== 2) return false;

  const left = Math.min(p0.x, p1.x);
  const right = left + Math.max(Math.abs(p1.x - p0.x), POSITION_MIN_BOX_WIDTH);
  return (
    px >= left - tolerance &&
    px <= right + tolerance &&
    py >= Math.min(...ys) - tolerance &&
    py <= Math.max(...ys) + tolerance
  );
}
