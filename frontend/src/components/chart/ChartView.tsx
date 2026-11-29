"use client";

import { useCallback, useEffect, useState } from "react";

import { ChartError, ChartSkeleton } from "@/components/chart/ChartStates";
import { IntervalSelector } from "@/components/chart/IntervalSelector";
import { Legend } from "@/components/chart/Legend";
import { PriceChart } from "@/components/chart/PriceChart";
import { QuoteCard } from "@/components/chart/QuoteCard";
import { SymbolPicker } from "@/components/chart/SymbolPicker";
import { WatchlistPanel } from "@/components/chart/WatchlistPanel";
import { useMarketData } from "@/components/chart/useMarketData";
import { CoinIcon } from "@/components/ui/CoinIcon";
import type { Market } from "@/lib/api/types";
import { type ChartBar, lastBar } from "@/lib/market/candles";
import { formatPrice, formatUtcClock } from "@/lib/market/format";
import type { Interval } from "@/lib/market/intervals";
import { chartHref } from "@/lib/market/params";

type Props = {
  readonly markets: readonly Market[];
  readonly marketsError: string | null;
  readonly initialSymbol: string;
  readonly initialInterval: Interval;
};

function useUtcClock(): string {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  return now ? formatUtcClock(now) : "";
}

/** The /chart workspace: toolbar, chart with legend, status bar and right-hand sidebar. */
export function ChartView({ markets, marketsError, initialSymbol, initialInterval }: Props) {
  const [symbol, setSymbol] = useState(initialSymbol);
  const [interval, setChartInterval] = useState(initialInterval);
  const [isPickerOpen, setPickerOpen] = useState(false);
  const [hovered, setHovered] = useState<ChartBar | null>(null);
  const { data, retry } = useMarketData(symbol, interval);
  const clock = useUtcClock();
  const market = markets.find((m) => m.id === symbol);
  const increment = market?.price_increment ?? "0.01";
  const latest = data.status === "ready" ? lastBar(data.bars) : null;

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
          <span aria-hidden className="ml-1 rounded border border-line px-1 text-[10px] text-muted">/</span>
        </button>
        <span aria-hidden className="h-5 w-px bg-line" />
        <IntervalSelector value={interval} onChange={selectInterval} />
        <span className="ml-auto text-[11px] text-muted">
          {data.status === "ready" && `Updated ${formatUtcClock(data.updatedAt)}`}
        </span>
        <button
          type="button"
          onClick={retry}
          aria-label="Refresh"
          className="rounded px-2 py-1 text-xs text-muted hover:bg-surface-2 hover:text-foreground"
        >
          ⟳
        </button>
      </header>

      <div className="flex min-h-0 flex-1">
        <main className="flex min-w-0 flex-1 flex-col">
          <div className="relative min-h-0 flex-1 bg-background">
            {data.status === "loading" && <ChartSkeleton />}
            {data.status === "ready" && data.bars.length === 0 && (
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
            {data.status === "ready" && data.bars.length > 0 && (
              <>
                <Legend
                  title={market?.description ?? symbol}
                  interval={interval}
                  bar={hovered ?? latest}
                  priceIncrement={increment}
                />
                <PriceChart bars={data.bars} priceIncrement={increment} onHover={setHovered} />
              </>
            )}
          </div>
          <footer className="flex h-7 shrink-0 items-center justify-between border-t border-line bg-surface px-3 font-mono text-[11px] text-muted">
            <span>{data.status === "ready" ? `${data.bars.length} candles` : ""}</span>
            <span>{clock}</span>
          </footer>
        </main>

        <aside className="hidden w-80 shrink-0 flex-col border-l border-line bg-surface md:flex">
          <WatchlistPanel current={symbol} markets={markets} onSelect={selectSymbol} />
          <QuoteCard symbol={symbol} market={market} stats={data.status === "ready" ? data.stats : null} />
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
