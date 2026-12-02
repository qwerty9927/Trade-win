import { normalizeProductId } from "@/lib/market/chartParams";

export interface QuoteGroup {
  readonly quote: string;
  readonly symbols: readonly string[];
}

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
