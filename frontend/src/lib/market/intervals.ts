/** Candle intervals the backend serves (mirrors backend `Interval`). */
export const INTERVALS = ["1m", "5m", "15m", "1h", "6h", "1d"] as const;

export type Interval = (typeof INTERVALS)[number];

export const DEFAULT_INTERVAL: Interval = "1h";

const SECONDS: Record<Interval, number> = {
  "1m": 60,
  "5m": 300,
  "15m": 900,
  "1h": 3_600,
  "6h": 21_600,
  "1d": 86_400,
};

export function isInterval(value: unknown): value is Interval {
  return typeof value === "string" && (INTERVALS as readonly string[]).includes(value);
}

/** Case-insensitive parse; falls back to `DEFAULT_INTERVAL`. */
export function parseInterval(raw: string | null | undefined): Interval {
  const value = raw?.trim().toLowerCase();
  return isInterval(value) ? value : DEFAULT_INTERVAL;
}

export function intervalSeconds(interval: Interval): number {
  return SECONDS[interval];
}

/** Toolbar label: "1D" for days, everything else as-is ("15m", "1h"). */
export function intervalLabel(interval: Interval): string {
  return interval.endsWith("d") ? interval.toUpperCase() : interval;
}
