import type { Market } from "@/lib/api/types";

export const ALL_QUOTES = "ALL";
const MAX_QUOTE_CHIPS = 5;

/** Most common quote currencies, most frequent first (ties alphabetical). */
export function topQuotes(markets: readonly Market[], limit = MAX_QUOTE_CHIPS): string[] {
  const counts = markets.reduce<ReadonlyMap<string, number>>(
    (acc, m) => new Map(acc).set(m.quote, (acc.get(m.quote) ?? 0) + 1),
    new Map(),
  );
  return [...counts.entries()]
    .sort(([a, countA], [b, countB]) => countB - countA || a.localeCompare(b))
    .slice(0, limit)
    .map(([quote]) => quote);
}

function score(market: Market, text: string): number {
  if (market.base.toLowerCase() === text) return 0;
  if (market.id.toLowerCase().startsWith(text)) return 1;
  return 2;
}

/**
 * Markets matching `quote` (or ALL) and free text (id, base or base name). Exact base matches
 * come first, then id prefix matches, then the rest — each group alphabetical.
 */
export function filterMarkets(
  markets: readonly Market[],
  quote: string,
  rawText: string,
): Market[] {
  const text = rawText.trim().toLowerCase();
  return markets
    .filter((m) => quote === ALL_QUOTES || m.quote === quote)
    .filter(
      (m) =>
        text === "" ||
        m.id.toLowerCase().includes(text) ||
        m.base_name.toLowerCase().includes(text),
    )
    .map((m) => ({ market: m, rank: score(m, text) }))
    .sort((a, b) => a.rank - b.rank || a.market.id.localeCompare(b.market.id))
    .map(({ market }) => market);
}

/** Wraps a highlighted index into `[0, length)`; -1 for an empty list. */
export function moveHighlight(current: number, delta: number, length: number): number {
  if (length === 0) return -1;
  return (((current + delta) % length) + length) % length;
}
