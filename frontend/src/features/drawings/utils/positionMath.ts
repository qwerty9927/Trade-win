/**
 * Long/short position planning: levels, risk-based sizing, R:R and P&L.
 *
 * Sizing follows the standard fixed-fractional rule used by charting position tools:
 * `qty = min(risk / loss-per-unit, account / entry-cost-per-unit)`. Fees are a flat
 * percentage of notional charged on both entry and exit, and they are counted in the
 * loss per unit, so the net loss at the stop equals the planned risk. Spot only: no leverage.
 */

export type PositionSide = "long" | "short";
export type RiskMode = "amount" | "percent";

export interface PositionAccount {
  readonly accountSize: number;
  readonly risk: number;
  readonly riskMode: RiskMode;
  readonly feeRatePct: number;
}

export interface PositionLevels {
  readonly entry: number;
  readonly target: number;
  readonly stop: number;
}

export interface PositionSizing {
  readonly riskAmount: number;
  readonly qty: number;
  readonly notional: number;
  readonly cappedByAccount: boolean;
  readonly feesAtTarget: number;
  readonly feesAtStop: number;
  readonly profitAtTarget: number;
  readonly lossAtStop: number;
  readonly balanceAtTarget: number;
  readonly balanceAtStop: number;
}

export interface PositionPlan {
  readonly side: PositionSide;
  readonly levels: PositionLevels;
  readonly problem: string | null;
  readonly rrRatio: number;
  readonly targetPct: number;
  readonly stopPct: number;
  readonly sizing: PositionSizing | null;
}

export const DEFAULT_POSITION_ACCOUNT: PositionAccount = {
  accountSize: 10_000,
  risk: 1,
  riskMode: "percent",
  feeRatePct: 0,
};

/** Legacy two-anchor drawings placed the stop at half the target distance. */
const LEGACY_STOP_FRACTION = 0.5;
const MAX_PERCENT = 100;
const POSITION_SIDES: Readonly<Record<string, PositionSide>> = {
  long_position: "long",
  short_position: "short",
};

/**
 * Reads `[entry, target, stop]` prices. Two prices are a legacy drawing whose stop
 * is derived from the target distance; fewer than two cannot describe a position.
 */
export function resolvePositionLevels(
  side: PositionSide,
  prices: readonly number[],
): PositionLevels | null {
  const [entry, second, third] = prices;
  if (entry === undefined || second === undefined) return null;
  if (third !== undefined) return { entry, target: second, stop: third };

  const distance = Math.abs(second - entry);
  const direction = side === "long" ? 1 : -1;
  return {
    entry,
    target: entry + direction * distance,
    stop: entry - direction * distance * LEGACY_STOP_FRACTION,
  };
}

export interface PlannedPosition extends PositionLevels {
  readonly side: PositionSide;
}

/** Side and levels of a Long/Short Position drawing; null for any other tool or too few anchors. */
export function plannedPositionOf(drawing: {
  readonly tool: string;
  readonly anchors: readonly { readonly price: string }[];
}): PlannedPosition | null {
  const side = POSITION_SIDES[drawing.tool];
  if (!side) return null;
  const levels = resolvePositionLevels(
    side,
    drawing.anchors.map((anchor) => Number(anchor.price)),
  );
  return levels ? { side, ...levels } : null;
}

/** Builds the full plan; `sizing` is null when the levels or the account can't be sized. */
export function computePositionPlan(
  side: PositionSide,
  levels: PositionLevels,
  account: PositionAccount,
): PositionPlan {
  const problem = findLevelProblem(side, levels);
  if (problem) {
    return { side, levels, problem, rrRatio: 0, targetPct: 0, stopPct: 0, sizing: null };
  }

  const reward = Math.abs(levels.target - levels.entry);
  const risk = Math.abs(levels.entry - levels.stop);
  return {
    side,
    levels,
    problem: null,
    rrRatio: reward / risk,
    targetPct: percentChange(levels.entry, levels.target),
    stopPct: percentChange(levels.entry, levels.stop),
    sizing: computeSizing(levels, account),
  };
}

/** Validates stored settings field by field, falling back to defaults for bad values. */
export function parsePositionAccount(raw: unknown): PositionAccount {
  const source = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  const riskMode: RiskMode =
    source.riskMode === "amount" || source.riskMode === "percent"
      ? source.riskMode
      : DEFAULT_POSITION_ACCOUNT.riskMode;
  const riskCeiling = riskMode === "percent" ? MAX_PERCENT : Number.POSITIVE_INFINITY;

  return {
    accountSize: pickNumber(source.accountSize, DEFAULT_POSITION_ACCOUNT.accountSize, (n) => n > 0),
    risk: pickNumber(source.risk, DEFAULT_POSITION_ACCOUNT.risk, (n) => n >= 0 && n <= riskCeiling),
    riskMode,
    feeRatePct: pickNumber(
      source.feeRatePct,
      DEFAULT_POSITION_ACCOUNT.feeRatePct,
      (n) => n >= 0 && n < MAX_PERCENT,
    ),
  };
}

function findLevelProblem(side: PositionSide, { entry, target, stop }: PositionLevels): string | null {
  if (!(entry > 0)) return "Entry must be above zero";
  if (side === "long") {
    if (!(target > entry)) return "Target must be above entry";
    if (!(stop < entry)) return "Stop must be below entry";
    return null;
  }
  if (!(target < entry)) return "Target must be below entry";
  if (!(stop > entry)) return "Stop must be above entry";
  return null;
}

function computeSizing(levels: PositionLevels, account: PositionAccount): PositionSizing | null {
  const riskAmount =
    account.riskMode === "percent" ? (account.accountSize * account.risk) / MAX_PERCENT : account.risk;
  if (!(account.accountSize > 0) || !(riskAmount > 0)) return null;

  const { entry, target, stop } = levels;
  const feeRate = account.feeRatePct / MAX_PERCENT;
  const lossPerUnit = Math.abs(entry - stop) + feeRate * (entry + stop);
  const qtyByRisk = riskAmount / lossPerUnit;
  const qtyByAccount = account.accountSize / (entry * (1 + feeRate));
  const qty = Math.min(qtyByRisk, qtyByAccount);

  const feesAtTarget = feeRate * qty * (entry + target);
  const feesAtStop = feeRate * qty * (entry + stop);
  const profitAtTarget = Math.abs(target - entry) * qty - feesAtTarget;
  const lossAtStop = Math.abs(entry - stop) * qty + feesAtStop;

  return {
    riskAmount,
    qty,
    notional: qty * entry,
    cappedByAccount: qtyByAccount < qtyByRisk,
    feesAtTarget,
    feesAtStop,
    profitAtTarget,
    lossAtStop,
    balanceAtTarget: account.accountSize + profitAtTarget,
    balanceAtStop: account.accountSize - lossAtStop,
  };
}

function percentChange(from: number, to: number): number {
  return ((to - from) / from) * MAX_PERCENT;
}

function pickNumber(value: unknown, fallback: number, isValid: (n: number) => boolean): number {
  return typeof value === "number" && Number.isFinite(value) && isValid(value) ? value : fallback;
}
