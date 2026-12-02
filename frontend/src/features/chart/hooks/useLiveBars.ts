"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { type LiveTrade, applyTrade } from "@/features/chart/utils/liveFeed";
import type { ChartBar } from "@/lib/market/candles";
import { type Interval, intervalSeconds } from "@/lib/market/intervals";

/** Live bars are tagged with the history array they extend, so a reload discards them. */
type LiveBars = {
  readonly source: readonly ChartBar[];
  readonly bars: readonly ChartBar[];
  readonly lastTradeId: number;
};

/** Folds live trades into the loaded history for the current interval. */
export function useLiveBars(history: readonly ChartBar[] | null, interval: Interval) {
  const [live, setLive] = useState<LiveBars | null>(null);
  const historyRef = useRef(history);
  const intervalRef = useRef(interval);

  useEffect(() => {
    historyRef.current = history;
    intervalRef.current = interval;
  }, [history, interval]);

  const onTrade = useCallback((trade: LiveTrade) => {
    const source = historyRef.current;
    if (!source) return;
    const secs = intervalSeconds(intervalRef.current);
    setLive((prev) => {
      const current = prev?.source === source ? prev : null;
      if (current && trade.tradeId <= current.lastTradeId) return prev; // duplicate or replay
      return {
        source,
        bars: applyTrade(current ? current.bars : source, trade, secs),
        lastTradeId: trade.tradeId,
      };
    });
  }, []);

  const bars = history !== null && live?.source === history ? live.bars : history;
  return { bars, onTrade };
}
