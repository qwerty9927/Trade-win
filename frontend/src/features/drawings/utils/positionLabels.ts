import type { PositionPlan } from "@/features/drawings/utils/positionMath";
import { formatChange, formatPercent } from "@/lib/utils/format";

export interface PositionLabels {
  readonly entry: string;
  readonly target: string;
  readonly stop: string;
}

const SEPARATOR = " · ";
const SMALL_PRICE_SIGNIFICANT_DIGITS = 6;
const WHOLE_QTY_DECIMALS = 4;
const FRACTIONAL_QTY_DECIMALS = 8;

/** Badge text for the entry, target and stop lines of a position drawing. */
export function formatPositionLabels(plan: PositionPlan): PositionLabels {
  const side = plan.side === "long" ? "Long" : "Short";
  const { target, stop } = plan.levels;

  if (plan.problem) {
    return {
      entry: `${side}${SEPARATOR}${plan.problem}`,
      target: `Target ${formatLevelPrice(target)}`,
      stop: `Stop ${formatLevelPrice(stop)}`,
    };
  }

  const { sizing } = plan;
  const entryParts = [side, `R:R ${plan.rrRatio.toFixed(2)}`];
  if (sizing) entryParts.push(`Qty ${formatQty(sizing.qty)}`);
  if (sizing?.cappedByAccount) entryParts.push("capped by account");

  return {
    entry: entryParts.join(SEPARATOR),
    target: withAmount(
      `Target ${formatLevelPrice(target)} (${formatPercent(plan.targetPct)})`,
      sizing?.profitAtTarget,
    ),
    stop: withAmount(
      `Stop ${formatLevelPrice(stop)} (${formatPercent(plan.stopPct)})`,
      sizing ? -sizing.lossAtStop : undefined,
    ),
  };
}

function withAmount(text: string, amount: number | undefined): string {
  return amount === undefined ? text : `${text}${SEPARATOR}${formatChange(amount)}`;
}

function formatLevelPrice(price: number): string {
  if (Math.abs(price) >= 1) {
    return price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  return price.toLocaleString("en-US", { maximumSignificantDigits: SMALL_PRICE_SIGNIFICANT_DIGITS });
}

function formatQty(qty: number): string {
  const decimals = qty >= 1 ? WHOLE_QTY_DECIMALS : FRACTIONAL_QTY_DECIMALS;
  return qty.toLocaleString("en-US", { maximumFractionDigits: decimals });
}
