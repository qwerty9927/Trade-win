import type { ChartBar } from "@/lib/market/candles";

export interface OlderPageResult {
  readonly bars: readonly ChartBar[];
  /** True when the page held nothing older: the start of the market's history. */
  readonly done: boolean;
}

/**
 * Unix-seconds `end` for the next scroll-back page: one second before the oldest bar loaded, so
 * the page's last bucket is the one just before it. `null` when nothing is loaded yet or the
 * series already holds `maxBars`.
 */
export function olderPageEnd(
  history: readonly ChartBar[],
  older: readonly ChartBar[],
  maxBars: number,
): number | null {
  const oldest = older[0] ?? history[0];
  if (!oldest || history.length + older.length >= maxBars) return null;
  return oldest.time - 1;
}

/**
 * `loaded` with the page's bars older than everything already loaded in front of it, so an
 * overlapping request (made before `loaded` caught up) cannot prepend the same bars twice.
 * `before` is the time the page was requested to end before.
 */
export function withOlderPage(
  loaded: readonly ChartBar[],
  page: readonly ChartBar[],
  before: number,
): OlderPageResult {
  if (!page.some((bar) => bar.time < before)) return { bars: loaded, done: true };
  const oldest = Math.min(before, loaded[0]?.time ?? before);
  const fresh = page.filter((bar) => bar.time < oldest);
  return fresh.length === 0 ? { bars: loaded, done: false } : { bars: [...fresh, ...loaded], done: false };
}
