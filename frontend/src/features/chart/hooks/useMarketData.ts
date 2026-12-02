import { useCallback, useEffect, useState } from "react";

import { MarketRequestError, fetchCandles, fetchStats, isAbort } from "@/lib/api/browserClient";
import { type ChartBar, toChartBars } from "@/lib/market/candles";
import type { Interval } from "@/lib/market/intervals";
import type { MarketStats } from "@/types/market";

export type MarketData =
  | { readonly status: "loading" }
  | {
      readonly status: "ready";
      readonly bars: readonly ChartBar[];
      readonly stats: MarketStats | null;
      readonly updatedAt: Date;
    }
  | { readonly status: "error"; readonly message: string; readonly httpStatus: number };

type Settled = Exclude<MarketData, { status: "loading" }>;

const LOADING: MarketData = { status: "loading" };

/** While a retry reloads the same market, keep showing its last good data (no chart flash). */
function currentData(
  settled: { key: string; data: Settled } | null,
  key: string,
  marketPrefix: string,
): MarketData {
  if (settled?.key === key) return settled.data;
  const isSameMarket = settled?.key.startsWith(marketPrefix) ?? false;
  return isSameMarket && settled?.data.status === "ready" ? settled.data : LOADING;
}

function toError(error: unknown): Settled {
  return error instanceof MarketRequestError
    ? { status: "error", message: error.message, httpStatus: error.status }
    : { status: "error", message: "Unexpected error", httpStatus: 0 };
}

/**
 * Candles (required) + 24h stats (optional) for one symbol/interval. Stale responses are
 * dropped: each request is keyed and aborted when the inputs change.
 */
export function useMarketData(
  symbol: string,
  interval: Interval,
): { readonly data: MarketData; readonly retry: () => void } {
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<{ key: string; data: Settled } | null>(null);
  const key = `${symbol}|${interval}|${attempt}`;

  useEffect(() => {
    const controller = new AbortController();
    const stats = fetchStats(symbol, controller.signal).catch((error: unknown) => {
      if (isAbort(error)) throw error;
      return null;
    });
    Promise.all([fetchCandles(symbol, interval, controller.signal), stats])
      .then(([candles, latest]) =>
        setSettled({
          key,
          data: { status: "ready", bars: toChartBars(candles), stats: latest, updatedAt: new Date() },
        }),
      )
      .catch((error: unknown) => {
        if (!isAbort(error)) setSettled({ key, data: toError(error) });
      });
    return () => controller.abort();
  }, [key, symbol, interval]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { data: currentData(settled, key, `${symbol}|${interval}|`), retry };
}
