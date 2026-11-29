"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { ChartError, ChartSkeleton } from "@/components/chart/ChartStates";
import { IntervalSelector } from "@/components/chart/IntervalSelector";
import { Legend } from "@/components/chart/Legend";
import { LiveStatus } from "@/components/chart/LiveStatus";
import { PriceChart } from "@/components/chart/PriceChart";
import { QuoteCard } from "@/components/chart/QuoteCard";
import { ReconnectBanner } from "@/components/chart/ReconnectBanner";
import { SymbolPicker } from "@/components/chart/SymbolPicker";
import { WatchlistPanel } from "@/components/chart/WatchlistPanel";
import { useLiveFeed } from "@/components/chart/useLiveFeed";
import { useMarketData } from "@/components/chart/useMarketData";
import { CoinIcon } from "@/components/ui/CoinIcon";
import type { Market } from "@/lib/api/types";
import { type ChartBar, lastBar } from "@/lib/market/candles";
import { formatPrice, formatUtcClock } from "@/lib/market/format";
import { type Interval, intervalSeconds } from "@/lib/market/intervals";
import { type LiveTrade, applyTrade, tickerToStats } from "@/lib/market/live";
import { chartHref } from "@/lib/market/params";

type Props = {
  readonly markets: readonly Market[];
  readonly marketsError: string | null;
  readonly initialSymbol: string;
  readonly initialInterval: Interval;
};

/** Live bars are tagged with the history array they extend, so a reload discards them. */
type LiveBars = {
  readonly source: readonly ChartBar[];
  readonly bars: readonly ChartBar[];
  readonly lastTradeId: number;
};

function useNow(): Date | null {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/** Folds live trades into the loaded history for the current interval. */
function useLiveBars(history: readonly ChartBar[] | null, interval: Interval) {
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

/** The /chart workspace: toolbar, live chart with legend, status bar and right-hand sidebar. */
export function ChartView({ markets, marketsError, initialSymbol, initialInterval }: Props) {
  const [symbol, setSymbol] = useState(initialSymbol);
  const [interval, setChartInterval] = useState(initialInterval);
  const [isPickerOpen, setPickerOpen] = useState(false);
  const [hovered, setHovered] = useState<ChartBar | null>(null);
  const { data, retry } = useMarketData(symbol, interval);
  const { bars, onTrade } = useLiveBars(data.status === "ready" ? data.bars : null, interval);
  const handlers = useMemo(() => ({ onTrade, onResync: retry }), [onTrade, retry]);
  const feed = useLiveFeed(symbol, handlers);
  const now = useNow();

  const market = markets.find((m) => m.id === symbol);
  const increment = market?.price_increment ?? "0.01";
  const latest = bars ? lastBar(bars) : null;
  const restStats = data.status === "ready" ? data.stats : null;
  const stats = feed.ticker ? tickerToStats(feed.ticker) : restStats;
  const retryIn =
    feed.retryAt !== null && now
      ? Math.max(0, Math.ceil((feed.retryAt - now.getTime()) / 1000))
      : null;
  const lastCandleAt = latest
    ? `${formatUtcClock(new Date(latest.time * 1000)).slice(0, 5)} UTC`
    : null;

  useEffect(() => {
    window.history.replaceState(null, "", chartHref({ symbol, interval }));
  }, [symbol, interval]);

  useEffect(() => {
    const price = latest ? ` ${formatPrice(latest.close, increment)}` : "";
    document.title = `${symbol}${price} · Trade-win`;
  }, [symbol, latest, increment]);

  const selectSymbol = useCallback((next: string) => {
    setSymbol(next);
    setHovered(null);
    setPickerOpen(false);
  }, []);

  const selectInterval = useCallback((next: Interval) => {
    setChartInterval(next);
    setHovered(null);
  }, []);

  return (
    <div className="flex h-dvh flex-col bg-background text-foreground">
      <header className="flex h-10 shrink-0 items-center gap-2 border-b border-line bg-background px-2">
        <button
          type="button"
          onClick={() => setPickerOpen(true)}
          aria-haspopup="dialog"
          className="flex items-center gap-1.5 rounded px-2 py-1 text-xs hover:bg-surface-2"
        >
          <CoinIcon code={symbol.split("-")[0]} />
          <span className="font-semibold">{symbol}</span>
          <span className="text-muted">Coinbase</span>
          <span aria-hidden className="ml-1 rounded border border-line px-1 text-[10px] text-muted">
            /
          </span>
        </button>
        <span aria-hidden className="h-5 w-px bg-line" />
        <IntervalSelector value={interval} onChange={selectInterval} />
        <span className="ml-auto" />
        <LiveStatus status={feed.status} retryIn={retryIn} />
        <button
          type="button"
          onClick={retry}
          aria-label="Reload history"
          className="rounded px-2 py-1 text-xs text-muted hover:bg-surface-2 hover:text-foreground"
        >
          ⟳
        </button>
      </header>

      <div className="flex min-h-0 flex-1">
        <main className="flex min-w-0 flex-1 flex-col">
          <div className="relative min-h-0 flex-1 bg-background">
            {data.status === "loading" && <ChartSkeleton />}
            {bars !== null && bars.length === 0 && (
              <p className="absolute inset-0 flex items-center justify-center text-xs text-muted">
                No trades for {symbol} in this period.
              </p>
            )}
            {data.status === "error" && (
              <ChartError
                symbol={symbol}
                message={data.message}
                httpStatus={data.httpStatus}
                onRetry={retry}
                onChoosePair={() => setPickerOpen(true)}
              />
            )}
            {bars !== null && bars.length > 0 && (
              <>
                <Legend
                  title={market?.description ?? symbol}
                  interval={interval}
                  bar={hovered ?? latest}
                  priceIncrement={increment}
                />
                <PriceChart bars={bars} priceIncrement={increment} onHover={setHovered} />
              </>
            )}
            {feed.status === "reconnecting" && bars !== null && (
              <ReconnectBanner
                lastCandleAt={lastCandleAt}
                retryIn={retryIn}
                onRetryNow={feed.retryNow}
              />
            )}
          </div>
          <footer className="flex h-7 shrink-0 items-center justify-between border-t border-line bg-surface px-3 font-mono text-[11px] text-muted">
            <span>{bars ? `${bars.length} candles` : ""}</span>
            <span>{now ? formatUtcClock(now) : ""}</span>
          </footer>
        </main>

        <aside className="hidden w-80 shrink-0 flex-col border-l border-line bg-surface md:flex">
          <WatchlistPanel current={symbol} markets={markets} onSelect={selectSymbol} />
          <QuoteCard symbol={symbol} market={market} stats={stats} />
        </aside>
      </div>

      {isPickerOpen && (
        <SymbolPicker
          markets={markets}
          marketsError={marketsError}
          current={symbol}
          onSelect={selectSymbol}
          onClose={() => setPickerOpen(false)}
        />
      )}
    </div>
  );
}
