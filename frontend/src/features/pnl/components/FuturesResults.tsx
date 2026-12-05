"use client";

import { QuantityRow, ResultNotice, Row } from "@/features/pnl/components/PanelControls";
import type { FuturesOutcome, FuturesResult } from "@/features/pnl/utils/futuresPnl";
import { formatChange, formatPercent, formatPrice } from "@/lib/utils/format";

type Props = {
  readonly outcome: FuturesOutcome | null;
  readonly qty: number | null;
  readonly base: string | undefined;
  readonly price: (value: number) => string;
};

/** Net P&L, ROE on margin and liquidation of a futures trade. */
export function FuturesResults({ outcome, qty, base, price }: Props) {
  if (!outcome?.ok) return <ResultNotice error={outcome?.error ?? null} />;

  const { result } = outcome;
  const tone = result.net >= 0 ? "text-up-text" : "text-down-text";
  const fundingLabel = result.funding >= 0 ? "Funding paid" : "Funding received";
  const liquidationText = result.liquidation === null ? "None" : price(result.liquidation);
  return (
    <div aria-live="polite" className="grid gap-2">
      <p className="flex items-baseline justify-between">
        <span className="text-subtle">Net P&amp;L</span>
        <span className={`font-mono text-lg font-semibold tabular-nums ${tone}`}>
          {formatChange(result.net)} <span className="text-xs">({formatPercent(result.roePct)} ROE)</span>
        </span>
      </p>
      <LiquidationWarning result={result} price={price} />
      <dl className="grid grid-cols-2 gap-x-2 gap-y-1">
        {qty !== null && <QuantityRow qty={qty} base={base} />}
        <Row label="Position value" value={formatPrice(result.notional)} />
        <Row label="Initial margin" value={formatPrice(result.initialMargin)} />
        <Row label="Gross P&L" value={formatChange(result.gross)} />
        <Row label="Fees" value={formatPrice(result.fees)} />
        <Row label={fundingLabel} value={formatPrice(Math.abs(result.funding))} />
        <Row label="Break-even" value={price(result.breakEven)} />
        <Row label="Liquidation (isolated)" value={liquidationText} tone="text-down-text" />
      </dl>
    </div>
  );
}

type WarningProps = {
  readonly result: FuturesResult;
  readonly price: (value: number) => string;
};

function LiquidationWarning({ result, price }: WarningProps) {
  if (!result.liquidatedBeforeExit || result.liquidation === null) return null;
  return (
    <p role="alert" className="rounded bg-down-soft p-2 text-down-text">
      Liquidated before this exit: the price reaches {price(result.liquidation)} first, and the whole{" "}
      {formatPrice(result.initialMargin)} margin is lost.
    </p>
  );
}
