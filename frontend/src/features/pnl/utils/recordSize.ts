import type { FillSide } from "@/features/pnl/types/futuresJournal";
import { qtyForMargin } from "@/features/pnl/utils/futuresPnl";

/** Quantities are stored and shown with at most this many decimals (satoshi precision). */
export const QTY_DECIMALS = 8;
const QTY_SCALE = 10 ** QTY_DECIMALS;

/** How the record form reads its size: base units (BTC), or a quote margin (USD). */
export type SizeUnit = "base" | "margin";

/** Base quantity of a fill; a margin buys margin × leverage ÷ price. Null when it can't be sized. */
export function quantityFor(
  unit: SizeUnit,
  size: number | null,
  price: number | null,
  leverage: number,
): number | null {
  if (size === null || !(size > 0)) return null;
  if (unit === "base") return size;
  const qty = price === null ? null : qtyForMargin(size, price, leverage);
  if (qty === null) return null;
  // Round down so the fill never needs more margin than was entered.
  const rounded = Math.floor(qty * QTY_SCALE) / QTY_SCALE;
  return rounded > 0 ? rounded : null;
}

/** "0.01677852" / "1,234.5": up to 8 decimals, no trailing zeros; "—" for non-numbers. */
export function formatQuantity(value: string | number): string {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) return "—";
  return parsed.toLocaleString("en-US", { maximumFractionDigits: QTY_DECIMALS });
}

/**
 * Why a take profit / stop loss pair can't be saved, or null. Mirrors the backend:
 * both or neither; a buy needs stop < price < target, a sell the reverse.
 */
export function exitLevelProblem(
  side: FillSide,
  price: number,
  takeProfit: number | null,
  stopLoss: number | null,
): string | null {
  if (takeProfit === null && stopLoss === null) return null;
  if (takeProfit === null || stopLoss === null) return "Set both take profit and stop loss, or neither.";
  const buy = side === "BUY";
  const word = buy ? "buy" : "sell";
  if (buy ? !(takeProfit > price) : !(takeProfit < price)) {
    return `Take profit must be ${buy ? "above" : "below"} the price for a ${word}.`;
  }
  if (buy ? !(stopLoss < price) : !(stopLoss > price)) {
    return `Stop loss must be ${buy ? "below" : "above"} the price for a ${word}.`;
  }
  return null;
}
