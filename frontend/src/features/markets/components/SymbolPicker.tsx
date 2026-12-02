"use client";

import { type KeyboardEvent, useMemo, useState } from "react";

import { CoinIcon } from "@/components/ui/CoinIcon";
import { ALL_QUOTES, filterMarkets, moveHighlight, topQuotes } from "@/features/markets/utils/symbolPicker";
import type { Market } from "@/types/market";

const MAX_ROWS = 100;

interface SymbolPickerProps {
  readonly markets: readonly Market[];
  readonly marketsError: string | null;
  readonly current: string;
  readonly onSelect: (symbol: string) => void;
  readonly onClose: () => void;
}

/** Command-palette style pair search: text + quote-currency chips, keyboard driven. */
export function SymbolPicker({ markets, marketsError, current, onSelect, onClose }: SymbolPickerProps) {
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
    if (event.key === "Enter" && visible[highlight]) onSelect(visible[highlight].id);
  };

  return (
    <div className="fixed inset-0 z-40" onClick={onClose}>
      <div
        role="dialog"
        aria-label="Choose a market"
        onKeyDown={onKeyDown}
        onClick={(event) => event.stopPropagation()}
        className="absolute top-11 left-2 w-[min(440px,calc(100vw-1rem))] rounded-lg border border-line bg-surface shadow-2xl"
      >
        <div className="flex items-center gap-2 border-b border-line px-3 py-2">
          <span aria-hidden className="text-muted">⌕</span>
          <input
            autoFocus
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setHighlight(0);
            }}
            placeholder="Search pairs, e.g. BTC or Ether"
            aria-label="Search pairs"
            className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-2"
          />
          <kbd className="rounded border border-line px-1 text-[10px] text-muted">esc</kbd>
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
        <p className="px-3 pt-2 pb-1 text-[10px] tracking-wider text-muted uppercase">
          {marketsError ?? `${results.length} of ${markets.length} online pairs`}
        </p>
        <ul role="listbox" aria-label="Pairs" className="max-h-80 overflow-y-auto px-1 pb-1">
          {visible.map((market, index) => (
            <li key={market.id} role="option" aria-selected={index === highlight}>
              <button
                type="button"
                onMouseEnter={() => setHighlight(index)}
                onClick={() => onSelect(market.id)}
                className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-left ${
                  index === highlight ? "bg-surface-3" : ""
                }`}
              >
                <CoinIcon code={market.base} size="md" />
                <span className="min-w-0 flex-1">
                  <span className={`block text-xs font-semibold ${market.id === current ? "text-accent" : ""}`}>
                    {market.id}
                  </span>
                  <span className="block truncate text-[11px] text-muted">{market.description}</span>
                </span>
              </button>
            </li>
          ))}
          {visible.length === 0 && !marketsError && (
            <li className="px-3 py-6 text-center text-xs text-muted">No pairs match “{text}”.</li>
          )}
        </ul>
        <p className="flex gap-3 border-t border-line px-3 py-1.5 text-[10px] text-muted">
          <span>↑↓ move</span>
          <span>↵ open</span>
          <span>esc close</span>
        </p>
      </div>
    </div>
  );
}
