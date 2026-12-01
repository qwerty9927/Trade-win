import type { ChartDrawing, DrawingAnchor, DrawingToolId } from "@/lib/api/types";
import type { ChartBar } from "@/lib/market/candles";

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
    const firstLogical = 0;
    const offset = (time - first.time) / step;
    return adapter.logicalToX(firstLogical + offset);
  }

  if (time > last.time) {
    const lastLogical = bars.length - 1;
    const offset = (time - last.time) / step;
    return adapter.logicalToX(lastLogical + offset);
  }

  // Binary search for bracketing bars [lo, lo + 1]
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
    case "crossline":
      return Math.abs(px - p0.x) <= tolerance || Math.abs(py - p0.y) <= tolerance;
    case "ray":
      if (!p1) return false;
      return hitTestRay(px, py, p0, p1, paneWidth, paneHeight, tolerance);
    case "extended_line":
      if (!p1) return false;
      return hitTestExtendedLine(px, py, p0, p1, paneWidth, paneHeight, tolerance);
    case "rectangle":
    case "gann_box":
    case "gann_square":
    case "gann_square_fixed":
    case "price_range":
    case "date_range":
    case "date_and_price_range":
    case "long_position":
    case "short_position":
    case "position_forecast":
    case "fixed_range_volume_profile": {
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
    case "circle":
    case "fib_circles": {
      if (!p1) return false;
      const r = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      const dist = Math.hypot(px - p0.x, py - p0.y);
      return Math.abs(dist - r) <= tolerance || dist <= r;
    }
    case "text":
    case "note":
    case "pin":
    case "table":
    case "comment":
    case "price_label":
    case "signpost":
    case "flag_mark":
    case "image":
    case "post":
    case "idea":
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
      if (tool === "triangle" || tool === "triangle_pattern") {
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

export interface RegressionResult {
  readonly startTime: number;
  readonly endTime: number;
  readonly startMid: number;
  readonly endMid: number;
  readonly stdDev: number;
}

/** Computes linear regression mean and 1σ band over bars in `[t1, t2]`. */
export function computeLinearRegression(
  bars: readonly ChartBar[],
  t1: number,
  t2: number,
): RegressionResult | null {
  const lo = Math.min(t1, t2);
  const hi = Math.max(t1, t2);
  const slice = bars.filter((b) => b.time >= lo && b.time <= hi);
  if (slice.length < 2) return null;

  const n = slice.length;
  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i += 1) {
    sumX += i;
    sumY += slice[i].close;
  }
  const meanX = sumX / n;
  const meanY = sumY / n;

  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i += 1) {
    const dx = i - meanX;
    num += dx * (slice[i].close - meanY);
    den += dx * dx;
  }
  const slope = den === 0 ? 0 : num / den;
  const intercept = meanY - slope * meanX;

  let sqErr = 0;
  for (let i = 0; i < n; i += 1) {
    const pred = intercept + slope * i;
    const diff = slice[i].close - pred;
    sqErr += diff * diff;
  }
  const stdDev = Math.sqrt(sqErr / n);

  return {
    startTime: slice[0].time,
    endTime: slice[n - 1].time,
    startMid: intercept,
    endMid: intercept + slope * (n - 1),
    stdDev,
  };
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

export interface VolumeBucket {
  readonly priceLow: number;
  readonly priceHigh: number;
  readonly volume: number;
  readonly ratio: number;
}

/** Computes horizontal volume profile buckets across `[startTime, endTime]`. */
export function computeVolumeProfile(
  bars: readonly ChartBar[],
  startTime: number,
  endTime: number,
  bucketCount = 16,
): VolumeBucket[] {
  const lo = Math.min(startTime, endTime);
  const hi = Math.max(startTime, endTime);
  const slice = bars.filter((b) => b.time >= lo && b.time <= hi);
  if (slice.length === 0 || bucketCount <= 0) return [];

  let minPrice = Infinity;
  let maxPrice = -Infinity;
  for (const b of slice) {
    if (b.low < minPrice) minPrice = b.low;
    if (b.high > maxPrice) maxPrice = b.high;
  }
  if (!Number.isFinite(minPrice) || !Number.isFinite(maxPrice) || maxPrice <= minPrice) {
    return [];
  }

  const step = (maxPrice - minPrice) / bucketCount;
  const totals = new Array<number>(bucketCount).fill(0);

  for (const b of slice) {
    const mid = (b.high + b.low + b.close) / 3;
    const idx = Math.min(bucketCount - 1, Math.max(0, Math.floor((mid - minPrice) / step)));
    totals[idx] += Math.max(b.volume, 0);
  }

  const peak = Math.max(...totals, 1);
  return totals.map((volume, idx) => ({
    priceLow: minPrice + idx * step,
    priceHigh: minPrice + (idx + 1) * step,
    volume,
    ratio: volume / peak,
  }));
}

export interface PositionMetrics {
  readonly entry: number;
  readonly target: number;
  readonly stop: number;
  readonly rrRatio: number;
  readonly rewardPct: number;
  readonly riskPct: number;
}

export function computePositionMetrics(
  isShort: boolean,
  entry: number,
  secondPrice: number,
): PositionMetrics {
  const diff = Math.abs(secondPrice - entry);
  const target = isShort ? entry - diff : entry + diff;
  const stop = isShort ? entry + diff * 0.5 : entry - diff * 0.5;
  const reward = Math.abs(target - entry);
  const risk = Math.abs(entry - stop);
  return {
    entry,
    target,
    stop,
    rrRatio: risk > 0 ? reward / risk : 0,
    rewardPct: entry > 0 ? (reward / entry) * 100 : 0,
    riskPct: entry > 0 ? (risk / entry) * 100 : 0,
  };
}
