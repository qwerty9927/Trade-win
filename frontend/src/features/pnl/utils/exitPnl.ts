import type { FuturesFill } from "@/features/pnl/types/futuresJournal";

/** Quote-currency P&L of a fill if price reaches each exit; null where the fill has no such level. */
export interface ExitPnl {
  readonly takeProfit: number | null;
  readonly stopLoss: number | null;
}

/** Price P&L at the fill's take profit and stop loss, before fees: (level − entry) × size, signed by side. */
export function exitPnl(fill: FuturesFill): ExitPnl {
  return {
    takeProfit: pnlAtLevel(fill, toLevel(fill.take_profit)),
    stopLoss: pnlAtLevel(fill, toLevel(fill.stop_loss)),
  };
}

/** Price P&L of the fill if price reaches `level`, before fees; null without a level. */
export function pnlAtLevel(fill: FuturesFill, level: number | null): number | null {
  if (level === null) return null;

  const direction = fill.side === "BUY" ? 1 : -1;
  return direction * (level - Number(fill.price)) * Number(fill.size);
}

function toLevel(value: string | null): number | null {
  return value === null ? null : Number(value);
}
