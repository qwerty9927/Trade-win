import { normalizeProductId } from "@/lib/market/chartParams";
import type { Watchlist } from "@/types/market";

export const MAX_WATCHLIST_NAME_LEN = 64;
export const MAX_WATCHLIST_SYMBOLS = 200;

export interface QuoteGroup {
  readonly quote: string;
  readonly symbols: readonly string[];
}

export type NameValidation =
  | { readonly ok: true; readonly value: string }
  | { readonly ok: false; readonly error: string };

/**
 * Keeps watchlist symbols that are valid `BASE-QUOTE` ids (others, e.g. "BITSTAMP:BTCUSD", are
 * skipped), de-duplicated, grouped by quote currency in first-seen order.
 */
export function groupByQuote(symbols: readonly string[]): QuoteGroup[] {
  const ids = [...new Set(symbols.map(normalizeProductId).filter((id) => id !== null))];
  const quotes = [...new Set(ids.map((id) => id.split("-")[1]))];
  return quotes.map((quote) => ({
    quote,
    symbols: ids.filter((id) => id.endsWith(`-${quote}`)),
  }));
}

/** Validates and trims a watchlist name to match backend `WatchlistName` rules (1–64 printable chars). */
export function validateWatchlistName(raw: string): NameValidation {
  const value = raw.trim();
  if (value.length === 0) {
    return { ok: false, error: "Watchlist name cannot be empty" };
  }
  if (value.length > MAX_WATCHLIST_NAME_LEN) {
    return { ok: false, error: `Watchlist name must be at most ${MAX_WATCHLIST_NAME_LEN} characters` };
  }
  if (/[\u0000-\u001f\u007f]/.test(value)) {
    return { ok: false, error: "Watchlist name contains invalid control characters" };
  }
  return { ok: true, value };
}

/** Appends a normalized `BASE-QUOTE` symbol if valid, not already listed, and under the 200-symbol cap. */
export function addSymbolToList(symbols: readonly string[], rawSymbol: string): readonly string[] {
  const normalized = normalizeProductId(rawSymbol);
  if (!normalized) return symbols;
  const alreadyListed = symbols.some((item) => item.trim().toUpperCase() === normalized);
  if (alreadyListed || symbols.length >= MAX_WATCHLIST_SYMBOLS) return symbols;
  return [...symbols, normalized];
}

/** Removes a symbol (case-insensitively) from a watchlist's symbol list while preserving order. */
export function removeSymbolFromList(symbols: readonly string[], rawSymbol: string): readonly string[] {
  const target = normalizeProductId(rawSymbol) ?? rawSymbol.trim().toUpperCase();
  return symbols.filter((item) => item.trim().toUpperCase() !== target);
}

/** Returns whether a normalized symbol is present in `symbols`. */
export function hasSymbolInList(symbols: readonly string[], rawSymbol: string): boolean {
  const target = normalizeProductId(rawSymbol);
  if (!target) return false;
  return symbols.some((item) => item.trim().toUpperCase() === target);
}

/** Resolves the active watchlist from `selectedId`, falling back to the first watchlist or `null`. */
export function pickActiveWatchlist(
  watchlists: readonly Watchlist[],
  selectedId: string | null,
): Watchlist | null {
  if (watchlists.length === 0) return null;
  if (selectedId) {
    const found = watchlists.find((w) => w.id === selectedId);
    if (found) return found;
  }
  return watchlists[0];
}
