/**
 * Profit, margin and liquidation of one USDⓈ-M (linear) perpetual futures trade.
 *
 * Formulas follow Binance (docs/research/binance-futures.md). Display maths only:
 * amounts are JS numbers, and Trade-win has no mark price, so every figure is an estimate.
 */

import { type TradeSide, directionOf, findInputError } from "@/features/pnl/utils/tradePnl";

/** Futures-only settings of a trade, on top of its side, prices, size and fee. */
export type FuturesSettings = {
  readonly leverage: number;
  /** Maintenance margin rate of the position's bracket, in %. */
  readonly maintenanceRatePct: number;
  /** Sum of the funding rates paid while the position is open, in %. Positive: longs pay shorts. */
  readonly fundingRatePct: number;
};

export type FuturesInput = FuturesSettings & {
  readonly side: TradeSide;
  readonly entry: number;
  readonly exit: number;
  readonly qty: number;
  /** Trading fee, a % of notional charged on entry and on exit. */
  readonly feeRatePct: number;
};

export interface FuturesResult {
  readonly notional: number;
  readonly initialMargin: number;
  /** Price P&L to the exit, or minus the whole margin if liquidated first. */
  readonly gross: number;
  /** Entry fee, plus the exit fee unless liquidated first. */
  readonly fees: number;
  /** Funding paid (positive) or received (negative). */
  readonly funding: number;
  readonly net: number;
  /** Net P&L over initial margin, as Binance's ROI. */
  readonly roePct: number;
  /** Exit price at which fees and funding are covered. */
  readonly breakEven: number;
  /** Isolated-margin liquidation price; null if the position can't be liquidated. */
  readonly liquidation: number | null;
  /** True when the exit lies at or beyond the liquidation price, so the trade never reaches it. */
  readonly liquidatedBeforeExit: boolean;
}

export type FuturesOutcome =
  | { readonly ok: true; readonly result: FuturesResult }
  | { readonly ok: false; readonly error: string };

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
const RATE_DECIMALS = 4;

export function computeFuturesPnl(input: FuturesInput): FuturesOutcome {
  const error = findInputError(input) ?? findFuturesError(input);
  if (error) return { ok: false, error };

  const { side, entry, exit, qty, leverage, maintenanceRatePct } = input;
  const direction = directionOf(side);
  const feeRate = input.feeRatePct / PERCENT;
  const notional = entry * qty;
  const initialMargin = notional / leverage;
  const liquidation = liquidationPrice({
    side,
    qty,
    entry,
    walletBalance: initialMargin,
    maintenanceRatePct,
    maintenanceAmount: 0,
  });
  const liquidatedBeforeExit = liquidation !== null && direction * (exit - liquidation) <= 0;
  // A liquidated isolated position loses its margin; it never pays the exit fee.
  const gross = liquidatedBeforeExit ? -initialMargin : direction * (exit - entry) * qty;
  const fees = feeRate * qty * (liquidatedBeforeExit ? entry : entry + exit);
  // Binance charges funding on mark-price notional; entry notional stands in for it here.
  const funding = direction * (input.fundingRatePct / PERCENT) * notional;
  const net = gross - fees - funding;

  return {
    ok: true,
    result: {
      notional,
      initialMargin,
      gross,
      fees,
      funding,
      net,
      roePct: (net / initialMargin) * PERCENT,
      breakEven: futuresBreakEven(input),
      liquidation,
      liquidatedBeforeExit,
    },
  };
}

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

/** Solves direction·(x − E) − fee·(E + x) − direction·funding·E = 0 for the exit x. */
function futuresBreakEven({ side, entry, feeRatePct, fundingRatePct }: FuturesInput): number {
  const direction = directionOf(side);
  const fee = feeRatePct / PERCENT;
  const funding = fundingRatePct / PERCENT;
  return (entry * (1 + direction * fee + funding)) / (1 - direction * fee);
}

function findFuturesError({ leverage, maintenanceRatePct, fundingRatePct }: FuturesInput): string | null {
  if (!(leverage >= 1 && leverage <= MAX_LEVERAGE)) return `Leverage must be from 1 to ${MAX_LEVERAGE}×`;
  const initialRatePct = PERCENT / leverage;
  if (!(maintenanceRatePct >= 0 && maintenanceRatePct < initialRatePct)) {
    const shown = initialRatePct.toLocaleString("en-US", { maximumFractionDigits: RATE_DECIMALS });
    return `Maintenance rate must be below ${shown}% (100% ÷ leverage)`;
  }
  if (!Number.isFinite(fundingRatePct)) return "Funding must be a number";
  return null;
}
