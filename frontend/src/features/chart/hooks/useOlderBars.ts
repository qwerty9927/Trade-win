"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { MAX_BARS } from "@/features/chart/utils/liveFeed";
import { olderPageEnd, withOlderPage } from "@/features/chart/utils/olderBars";
import { fetchCandles, isAbort } from "@/lib/api/browserClient";
import { type ChartBar, toChartBars } from "@/lib/market/candles";
import type { Interval } from "@/lib/market/intervals";

/** Scroll-back bars are tagged with the history array they extend, so a reload discards them. */
type OlderBars = {
  readonly source: readonly ChartBar[];
  readonly bars: readonly ChartBar[];
  readonly done: boolean;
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
  const current = history !== null && older?.source === history ? older : null;
  const inputsRef = useRef({ symbol, interval, history, current });
  const pendingRef = useRef<AbortController | null>(null);

  useEffect(() => {
    inputsRef.current = { symbol, interval, history, current };
  }, [symbol, interval, history, current]);

  // A new history (market, interval or reload) abandons any page still loading for the old one.
  useEffect(
    () => () => {
      pendingRef.current?.abort();
      pendingRef.current = null;
    },
    [history],
  );

  const loadOlder = useCallback(() => {
    const { symbol, interval, history, current } = inputsRef.current;
    if (!history || pendingRef.current || current?.done) return;
    const loaded = current?.bars ?? NONE;
    const end = olderPageEnd(history, loaded, MAX_BARS);
    if (end === null) {
      setOlder({ source: history, bars: loaded, done: true });
      return;
    }
    const controller = new AbortController();
    pendingRef.current = controller;
    const settle = (next: (prev: OlderBars | null) => OlderBars | null) => {
      if (pendingRef.current === controller) pendingRef.current = null;
      setOlder((prev) => (prev === null || prev.source === history ? next(prev) : prev));
    };
    fetchCandles(symbol, interval, controller.signal, undefined, end)
      .then((candles) => {
        settle((prev) => {
          const base = prev?.bars ?? NONE;
          const result = withOlderPage(base, toChartBars(candles), end + 1);
          return { source: history, ...result };
        });
      })
      .catch((error: unknown) => {
        if (isAbort(error)) return;
        // Stop paging this history on failure; a reload or market switch starts afresh.
        settle((prev) => ({ source: history, bars: prev?.bars ?? NONE, done: true }));
      });
  }, []);

  return { olderBars: current?.bars ?? NONE, loadOlder };
}
