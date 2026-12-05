/**
 * Profit and loss of one spot trade, opened at `entry` and closed at `exit`.
 *
 * Fees are a flat percentage of notional charged on both the entry and the exit.
 * Return is net P&L over what opening the trade cost (notional plus the entry fee).
 * Display maths only: amounts are JS numbers and are rounded when shown.
 */

export type TradeSide = "long" | "short";

export interface TradeInput {
  readonly side: TradeSide;
  readonly entry: number;
  readonly exit: number;
  readonly qty: number;
  readonly feeRatePct: number;
}

export interface TradeResult {
  readonly notional: number;
  readonly gross: number;
  readonly fees: number;
  readonly net: number;
  readonly returnPct: number;
  readonly breakEven: number;
}

export type TradeOutcome =
  | { readonly ok: true; readonly result: TradeResult }
  | { readonly ok: false; readonly error: string };

const PERCENT = 100;

export function computeTradePnl(input: TradeInput): TradeOutcome {
  const error = findInputError(input);
  if (error) return { ok: false, error };

  const { side, entry, exit, qty, feeRatePct } = input;
  const feeRate = feeRatePct / PERCENT;
  const notional = entry * qty;
  const direction = directionOf(side);
  const gross = direction * (exit - entry) * qty;
  const fees = feeRate * qty * (entry + exit);
  const net = gross - fees;
  const openingCost = notional * (1 + feeRate);

  return {
    ok: true,
    result: {
      notional,
      gross,
      fees,
      net,
      returnPct: (net / openingCost) * PERCENT,
      breakEven: breakEvenPrice(side, entry, feeRatePct),
    },
  };
}

/** +1 for a long, −1 for a short: the sign of P&L per unit of price rise. */
export function directionOf(side: TradeSide): 1 | -1 {
  return side === "long" ? 1 : -1;
}

/** Exit price at which net P&L is zero once entry and exit fees are paid. */
export function breakEvenPrice(side: TradeSide, entry: number, feeRatePct: number): number {
  const feeRate = feeRatePct / PERCENT;
  return side === "long"
    ? (entry * (1 + feeRate)) / (1 - feeRate)
    : (entry * (1 - feeRate)) / (1 + feeRate);
}

/** Units that `amount` buys at `entry` after paying the entry fee; null if it buys nothing. */
export function qtyForAmount(amount: number, entry: number, feeRatePct: number): number | null {
  if (!(amount > 0) || !(entry > 0)) return null;
  return amount / (entry * (1 + feeRatePct / PERCENT));
}

/** First problem with a trade's prices, size or fee, or null when they are usable. */
export function findInputError({ entry, exit, qty, feeRatePct }: TradeInput): string | null {
  if (!(entry > 0)) return "Entry must be above zero";
  if (!(exit > 0)) return "Exit must be above zero";
  if (!(qty > 0)) return "Size must be above zero";
  if (!(feeRatePct >= 0 && feeRatePct < PERCENT)) return "Fee must be from 0 to under 100%";
  return null;
}
