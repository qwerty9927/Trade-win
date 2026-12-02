"use client";

import { useEffect, useState } from "react";

import { ChangeBadge } from "@/components/ui/ChangeBadge";
import { groupByQuote } from "@/features/markets/utils/watchlist";
import { fetchStats, fetchWatchlists, isAbort } from "@/lib/api/browserClient";
import { formatPrice } from "@/lib/utils/format";
import type { Market, MarketStats, Watchlist } from "@/types/market";

/** Stats are fetched per row, so cap the rows to stay well inside the provider's rate limit. */
const MAX_PRICED_ROWS = 20;

type Props = {
  readonly current: string;
  readonly markets: readonly Market[];
  readonly onSelect: (symbol: string) => void;
};

type Loaded = { readonly watchlists: readonly Watchlist[] } | { readonly error: string };

function useWatchlists(): Loaded | null {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetchWatchlists(controller.signal)
      .then((watchlists) => setLoaded({ watchlists }))
      .catch((error: unknown) => {
        if (!isAbort(error)) setLoaded({ error: "Watchlists unavailable" });
      });
    return () => controller.abort();
  }, []);
  return loaded;
}

function useRowStats(symbols: readonly string[]): ReadonlyMap<string, MarketStats> {
  const [stats, setStats] = useState<ReadonlyMap<string, MarketStats>>(new Map());
  const key = symbols.slice(0, MAX_PRICED_ROWS).join(",");
  useEffect(() => {
    const controller = new AbortController();
    const wanted = key === "" ? [] : key.split(",");
    Promise.all(
      wanted.map((symbol) =>
        fetchStats(symbol, controller.signal).then(
          (s) => [symbol, s] as const,
          () => null,
        ),
      ),
    ).then((rows) => {
      if (!controller.signal.aborted) setStats(new Map(rows.filter((row) => row !== null)));
    });
    return () => controller.abort();
  }, [key]);
  return stats;
}

/** Right-hand watchlist: rows grouped by quote currency with last price and 24h change. */
export function WatchlistPanel({ current, markets, onSelect }: Props) {
  const loaded = useWatchlists();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const watchlists = loaded && "watchlists" in loaded ? loaded.watchlists : [];
  const active = watchlists.find((w) => w.id === selectedId) ?? watchlists[0];
  const groups = groupByQuote(active?.symbols ?? []);
  const stats = useRowStats(groups.flatMap((g) => g.symbols));
  const increments = new Map(markets.map((m) => [m.id, m.price_increment]));

  return (
    <section aria-label="Watchlist" className="min-h-0 flex-1 overflow-y-auto">
      <header className="flex items-center justify-between px-3 py-2">
        {watchlists.length > 1 ? (
          <select
            aria-label="Watchlist"
            value={active?.id}
            onChange={(event) => setSelectedId(event.target.value)}
            className="bg-transparent text-sm font-semibold outline-none"
          >
            {watchlists.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        ) : (
          <h2 className="text-sm font-semibold">{active?.name ?? "Watchlist"}</h2>
        )}
      </header>
      <div className="grid grid-cols-[1fr_auto_4.5rem] gap-x-2 px-3 text-[10px] text-muted">
        <span>Symbol</span>
        <span className="text-right">Last</span>
        <span className="text-right">24h</span>
      </div>
      {loaded === null && <p className="px-3 py-4 text-xs text-muted">Loading watchlists…</p>}
      {loaded && "error" in loaded && <p className="px-3 py-4 text-xs text-down-text">{loaded.error}</p>}
      {loaded && "watchlists" in loaded && groups.length === 0 && (
        <p className="px-3 py-4 text-xs text-muted">
          No pairs yet. Add Coinbase pairs such as BTC-USD to a watchlist to see them here.
        </p>
      )}
      {groups.map((group) => (
        <div key={group.quote} className="mt-2">
          <p className="px-3 py-1 text-[10px] tracking-wider text-muted uppercase">
            Crypto · {group.quote}
          </p>
          {group.symbols.map((symbol) => {
            const row = stats.get(symbol);
            return (
              <button
                key={symbol}
                type="button"
                onClick={() => onSelect(symbol)}
                aria-current={symbol === current}
                className={`grid w-full grid-cols-[1fr_auto_4.5rem] items-center gap-x-2 px-3 py-1.5 text-left text-xs hover:bg-surface-2 ${
                  symbol === current ? "bg-surface-3" : ""
                }`}
              >
                <span className="font-medium">{symbol}</span>
                <span className="font-mono tabular-nums">
                  {row ? formatPrice(row.last, increments.get(symbol)) : "—"}
                </span>
                <span className="text-right">{row && <ChangeBadge percent={row.change_percent} />}</span>
              </button>
            );
          })}
        </div>
      ))}
    </section>
  );
}
