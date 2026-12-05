/**
 * Liquidation and margin sizing of a USDⓈ-M (linear) perpetual futures position.
 *
 * Formulas follow Binance (docs/research/binance-futures.md). Display maths only:
 * amounts are JS numbers, and Trade-win has no mark price, so every figure is an estimate.
 */

export type TradeSide = "long" | "short";

export interface LiquidationInput {
  readonly side: TradeSide;
  readonly qty: number;
  readonly entry: number;
  /** Margin backing the position: the isolated margin, or a cross balance net of other positions. */
  readonly walletBalance: number;
  readonly maintenanceRatePct: number;
  /** The bracket's maintenance amount (Binance's `cum`); 0 in the first bracket. */
  readonly maintenanceAmount: number;
}

const PERCENT = 100;
/** Highest leverage Binance offers on USDⓈ-M perpetuals. */
export const MAX_LEVERAGE = 125;

/** One-way-mode liquidation price; null when the position can't be liquidated (price ≤ 0). */
export function liquidationPrice(input: LiquidationInput): number | null {
  const { side, qty, entry, walletBalance, maintenanceRatePct, maintenanceAmount } = input;
  const direction = directionOf(side);
  const maintenanceRate = maintenanceRatePct / PERCENT;
  const price =
    (walletBalance + maintenanceAmount - direction * qty * entry) /
    (qty * maintenanceRate - direction * qty);
  return price > 0 ? price : null;
}

/** Margin of `margin` quote currency at `leverage` buys this many units at `entry`; null if nothing. */
export function qtyForMargin(margin: number, entry: number, leverage: number): number | null {
  if (!(margin > 0) || !(entry > 0) || !(leverage > 0)) return null;
  return (margin * leverage) / entry;
}

/** +1 for a long, −1 for a short: the sign of P&L per unit of price rise. */
export function directionOf(side: TradeSide): 1 | -1 {
  return side === "long" ? 1 : -1;
}
