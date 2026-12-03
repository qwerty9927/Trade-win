"use client";

import { type KeyboardEvent, useMemo, useState } from "react";

import { CoinIcon } from "@/components/ui/CoinIcon";
import { ALL_QUOTES, filterMarkets, moveHighlight, topQuotes } from "@/features/markets/utils/symbolPicker";
import { hasSymbolInList } from "@/features/markets/utils/watchlist";
import type { Market } from "@/types/market";

const MAX_ROWS = 100;

interface Props {
  readonly watchlistName: string;
  readonly watchlistSymbols: readonly string[];
  readonly markets: readonly Market[];
  readonly marketsError?: string | null;
  readonly saving: boolean;
  readonly onToggleSymbol: (symbol: string, isListed: boolean) => void;
  readonly onClose: () => void;
}

/** Searchable pair picker modal for adding/removing Coinbase pairs on the active watchlist. */
export function WatchlistAddSymbolPopover({
  watchlistName,
  watchlistSymbols,
  markets,
  marketsError = null,
  saving,
  onToggleSymbol,
  onClose,
}: Props) {
  const [text, setText] = useState("");
  const [quote, setQuote] = useState(ALL_QUOTES);
  const [highlight, setHighlight] = useState(0);

  const quotes = useMemo(() => [ALL_QUOTES, ...topQuotes(markets)], [markets]);
  const results = useMemo(() => filterMarkets(markets, quote, text), [markets, quote, text]);
  const visible = results.slice(0, MAX_ROWS);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") return onClose();
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setHighlight((h) => moveHighlight(h, event.key === "ArrowDown" ? 1 : -1, visible.length));
    }
    if (event.key === "Enter" && visible[highlight] && !saving) {
      event.preventDefault();
      const target = visible[highlight].id;
      onToggleSymbol(target, hasSymbolInList(watchlistSymbols, target));
    }
  };

  return (
    <div className="fixed inset-0 z-40" onClick={onClose}>
      <div
        role="dialog"
        aria-label={`Add symbols to ${watchlistName}`}
        data-testid="watchlist-add-symbol-dialog"
        onKeyDown={onKeyDown}
        onClick={(event) => event.stopPropagation()}
        className="fixed right-4 top-14 w-[min(380px,calc(100vw-2rem))] rounded-lg border border-line bg-surface shadow-2xl"
      >
        <div className="flex items-center gap-2 border-b border-line px-3 py-2">
          <span aria-hidden className="text-muted">
            ⌕
          </span>
          <input
            autoFocus
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setHighlight(0);
            }}
            placeholder={`Add pair to ${watchlistName}…`}
            aria-label="Search pairs to add"
            className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-2"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close add symbol dialog"
            className="rounded border border-line px-1.5 py-0.5 text-[10px] text-muted hover:text-foreground"
          >
            esc
          </button>
        </div>

        <div className="flex flex-wrap gap-1 px-3 pt-2" role="radiogroup" aria-label="Quote currency">
          {quotes.map((q) => (
            <button
              key={q}
              type="button"
              role="radio"
              aria-checked={q === quote}
              onClick={() => {
                setQuote(q);
                setHighlight(0);
              }}
              className={`rounded px-2 py-0.5 text-xs ${
                q === quote ? "bg-surface-2 text-foreground" : "text-muted hover:text-foreground"
              }`}
            >
              {q === ALL_QUOTES ? "All" : q}
            </button>
          ))}
        </div>

        <p className="px-3 pb-1 pt-2 text-[10px] tracking-wider text-muted uppercase">
          {marketsError ?? `${results.length} of ${markets.length} online pairs`}
        </p>

        <ul role="listbox" aria-label="Available pairs" className="max-h-72 overflow-y-auto px-1 pb-1">
          {visible.map((market, index) => {
            const listed = hasSymbolInList(watchlistSymbols, market.id);
            return (
              <li key={market.id} role="option" aria-selected={listed}>
                <button
                  type="button"
                  disabled={saving}
                  onMouseEnter={() => setHighlight(index)}
                  onClick={() => onToggleSymbol(market.id, listed)}
                  className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-left disabled:opacity-50 ${
                    index === highlight ? "bg-surface-3" : ""
                  }`}
                >
                  <CoinIcon code={market.base} size="md" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-semibold">{market.id}</span>
                    <span className="block truncate text-[11px] text-muted">{market.description}</span>
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                      listed ? "bg-up-soft text-up-text" : "bg-surface-2 text-subtle"
                    }`}
                  >
                    {listed ? "Added ✓" : "+ Add"}
                  </span>
                </button>
              </li>
            );
          })}
          {visible.length === 0 && !marketsError && (
            <li className="px-3 py-6 text-center text-xs text-muted">No pairs match “{text}”.</li>
          )}
        </ul>

        <div className="flex items-center justify-between border-t border-line px-3 py-1.5 text-[10px] text-muted">
          <span>↑↓ move · ↵ toggle</span>
          <button
            type="button"
            onClick={onClose}
            className="font-semibold text-foreground hover:underline"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
