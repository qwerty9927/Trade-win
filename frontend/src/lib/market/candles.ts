import type { Candle } from "@/lib/api/types";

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

/** The last bar, or `null` for an empty series. */
export function lastBar<T>(bars: readonly T[]): T | null {
  return bars.length > 0 ? bars[bars.length - 1] : null;
}
