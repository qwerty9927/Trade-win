import type { FuturesFill } from "@/features/pnl/types/futuresJournal";

/** Fills worth listing: drops reversal entries and the fills they cancelled, keeping order. */
export function visibleFills(fills: readonly FuturesFill[]): FuturesFill[] {
  const reversed = new Set(
    fills.flatMap((fill) =>
      fill.trade_type === "REVERSAL" && fill.original_trade_id !== null ? [fill.original_trade_id] : [],
    ),
  );
  return fills.filter((fill) => fill.trade_type !== "REVERSAL" && !reversed.has(fill.trade_id));
}
