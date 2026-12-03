import type { Candle } from "@/types/market";

/** Numeric OHLCV bar in the shape the chart library expects (time in Unix seconds). */
export interface ChartBar {
  readonly time: number;
  readonly open: number;
  readonly high: number;
  readonly low: number;
  readonly close: number;
  readonly volume: number;
}

export interface Ohlc {
  readonly open: number;
  readonly high: number;
  readonly low: number;
  readonly close: number;
}

/** Parses decimal strings; drops malformed rows; returns oldest first with unique times. */
export function toChartBars(candles: readonly Candle[]): ChartBar[] {
  const parsed = candles
    .map((c) => ({
      time: c.time,
      open: Number(c.open),
      high: Number(c.high),
      low: Number(c.low),
      close: Number(c.close),
      volume: Number(c.volume),
    }))
    .filter((bar) => Object.values(bar).every(Number.isFinite));
  const byTime = new Map(parsed.map((bar) => [bar.time, bar]));
  return [...byTime.values()].sort((a, b) => a.time - b.time);
}

export function isUpBar(bar: Ohlc): boolean {
  return bar.close >= bar.open;
}

export type BarsChange =
  | { readonly kind: "reset" }
  | { readonly kind: "update"; readonly bars: readonly ChartBar[] }
  | { readonly kind: "prepend"; readonly added: number };

/**
 * How the chart should apply `next` after `prev`: `update` the trailing bars in place when only
 * the last bar changed or one bar was appended (as live trades do), `prepend` when older bars
 * were added in front of an unchanged series (scrolling back), otherwise `reset`.
 */
export function diffBars(prev: readonly ChartBar[], next: readonly ChartBar[]): BarsChange {
  const added = next.length - prev.length;
  if (isPrepend(prev, next, added)) return { kind: "prepend", added };
  const sameStart = prev.length > 0 && next.length > 0 && prev[0].time === next[0].time;
  if (!sameStart || (added !== 0 && added !== 1)) return { kind: "reset" };
  return sharesPrefix(prev, next, prev.length - 1)
    ? { kind: "update", bars: next.slice(prev.length - 1) }
    : { kind: "reset" };
}

/** The bar at exactly `time` (Unix seconds), found by binary search over oldest-first bars. */
export function findBarAt<T extends { readonly time: number }>(
  bars: readonly T[],
  time: number,
): T | null {
  let low = 0;
  let high = bars.length - 1;

  while (low <= high) {
    const mid = (low + high) >>> 1;
    const midTime = bars[mid].time;
    if (midTime === time) return bars[mid];
    if (midTime < time) low = mid + 1;
    else high = mid - 1;
  }
  return null;
}

/**
 * Older bars (a scroll-back page) placed in front of `current`. Only bars strictly older than
 * `current` are kept, and `current` bars are reused so the chart can tell nothing else changed.
 */
export function mergeOlderBars(
  older: readonly ChartBar[],
  current: readonly ChartBar[],
): readonly ChartBar[] {
  const first = current[0];
  if (!first) return current;
  const before = older.filter((bar) => bar.time < first.time);
  return before.length === 0 ? current : [...before, ...current];
}

function isPrepend(prev: readonly ChartBar[], next: readonly ChartBar[], added: number): boolean {
  return added > 0 && prev.length > 0 && prev.every((bar, index) => next[index + added] === bar);
}

/** Whether the first `count` bars of `prev` are the same objects in `next` (no copy made). */
function sharesPrefix(prev: readonly ChartBar[], next: readonly ChartBar[], count: number): boolean {
  for (let index = 0; index < count; index += 1) {
    if (next[index] !== prev[index]) return false;
  }
  return true;
}

/** The last bar, or `null` for an empty series. */
export function lastBar<T>(bars: readonly T[]): T | null {
  return bars.length > 0 ? bars[bars.length - 1] : null;
}
