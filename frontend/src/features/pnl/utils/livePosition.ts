/**
 * Live figures of your recorded futures position at the latest price.
 *
 * Display maths only (JS numbers); the last trade price stands in for Binance's mark
 * price, and the closing fee is not deducted, so every figure is an estimate.
 */

import { liquidationPrice } from "@/features/pnl/utils/futuresPnl";
import { type TradeSide, directionOf } from "@/features/pnl/utils/tradePnl";
import type { FuturesPosition } from "@/features/pnl/types/futuresJournal";

const PERCENT = 100;

export interface LivePositionPnl {
  readonly side: TradeSide;
  /** Price P&L of the open size at `lastPrice`, before the closing fee. */
  readonly unrealized: number;
  /** Isolated margin the position needs at its entry: entry × size ÷ leverage. */
  readonly initialMargin: number;
  /** Unrealized P&L over the initial margin, as Binance's ROE. */
  readonly roePct: number;
  /** Position value at `lastPrice`. */
  readonly notional: number;
  /** Isolated-margin liquidation price; null when it can't be liquidated. */
  readonly liquidation: number | null;
}

/** Live P&L of an open position, or null when flat, unpriced or malformed. */
export function livePositionPnl(
  position: FuturesPosition,
  lastPrice: number | null,
  maintenanceRatePct: number,
): LivePositionPnl | null {
  if (position.side === "FLAT" || lastPrice === null || position.leverage === null) return null;
  const qty = Number(position.size);
  const entry = Number(position.entry_price);
  if (!(qty > 0) || !(entry > 0) || !(lastPrice > 0)) return null;

  const side: TradeSide = position.side === "LONG" ? "long" : "short";
  const unrealized = directionOf(side) * (lastPrice - entry) * qty;
  const initialMargin = (entry * qty) / position.leverage;
  return {
    side,
    unrealized,
    initialMargin,
    roePct: (unrealized / initialMargin) * PERCENT,
    notional: lastPrice * qty,
    liquidation: liquidationPrice({
      side,
      qty,
      entry,
      walletBalance: initialMargin,
      maintenanceRatePct,
      maintenanceAmount: 0,
    }),
  };
}
