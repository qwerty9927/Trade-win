import type { FuturesFill } from "@/features/pnl/types/futuresJournal";

/** Quote-currency P&L of a fill if price reaches each exit; null where the fill has no such level. */
export interface ExitPnl {
  readonly takeProfit: number | null;
  readonly stopLoss: number | null;
}

/** Price P&L at the fill's take profit and stop loss, before fees: (level − entry) × size, signed by side. */
export function exitPnl(fill: FuturesFill): ExitPnl {
  return {
    takeProfit: pnlAt(fill, fill.take_profit),
    stopLoss: pnlAt(fill, fill.stop_loss),
  };
}

function pnlAt(fill: FuturesFill, level: string | null): number | null {
  if (level === null) return null;

  const direction = fill.side === "BUY" ? 1 : -1;
  return direction * (Number(level) - Number(fill.price)) * Number(fill.size);
}
