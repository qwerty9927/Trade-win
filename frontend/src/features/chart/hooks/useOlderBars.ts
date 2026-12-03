"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { MAX_BARS } from "@/features/chart/utils/liveFeed";
import { OlderPager } from "@/features/chart/utils/olderPager";
import { fetchCandles } from "@/lib/api/browserClient";
import { type ChartBar, toChartBars } from "@/lib/market/candles";
import type { Interval } from "@/lib/market/intervals";

/** Scroll-back bars are tagged with the history array they extend, so a reload discards them. */
type OlderBars = {
  readonly source: readonly ChartBar[];
  readonly bars: readonly ChartBar[];
};

const NONE: readonly ChartBar[] = [];

/**
 * Pages of bars older than the loaded history, fetched one at a time by `loadOlder` (called as
 * the user scrolls near the left edge) until the market's start or `MAX_BARS` is reached.
 */
export function useOlderBars(
  symbol: string,
  interval: Interval,
  history: readonly ChartBar[] | null,
): { readonly olderBars: readonly ChartBar[]; readonly loadOlder: () => void } {
  const [older, setOlder] = useState<OlderBars | null>(null);
  const pagerRef = useRef<OlderPager | null>(null);

  // One pager per history (market, interval or reload); the old one's pending page is abandoned.
  useEffect(() => {
    if (!history) return;
    const fetchPage = (end: number, signal: AbortSignal) =>
      fetchCandles(symbol, interval, signal, undefined, end).then(toChartBars);
    const pager = new OlderPager(
      history,
      fetchPage,
      (bars) => setOlder({ source: history, bars }),
      MAX_BARS,
    );
    pagerRef.current = pager;
    return () => {
      pager.dispose();
      if (pagerRef.current === pager) pagerRef.current = null;
    };
  }, [symbol, interval, history]);

  const loadOlder = useCallback(() => pagerRef.current?.loadOlder(), []);

  return { olderBars: older?.source === history ? older.bars : NONE, loadOlder };
}
