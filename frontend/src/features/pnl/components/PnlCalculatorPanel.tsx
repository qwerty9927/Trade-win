"use client";

import { memo, useState } from "react";

import { NumberInput } from "@/components/ui/NumberInput";
import {
  type TradeOutcome,
  type TradeSide,
  computeTradePnl,
  qtyForAmount,
} from "@/features/pnl/utils/tradePnl";
import { formatChange, formatPercent, formatPrice } from "@/lib/utils/format";

type SizeMode = "qty" | "amount";

type PlannedPosition = {
  readonly side: TradeSide;
  readonly entry: number;
  readonly target: number;
  readonly stop: number;
};

type Props = {
  readonly symbol: string;
  readonly priceIncrement: string | undefined;
  readonly lastPrice: number | null;
  readonly defaultFeeRatePct: number;
  /** Levels of the selected Long/Short Position drawing, if one is selected. */
  readonly plannedPosition: PlannedPosition | null;
};

const SIDES: readonly TradeSide[] = ["long", "short"];

/** Calculator for the P&L of one trade on the current symbol, with live exit pricing. */
export const PnlCalculatorPanel = memo(function PnlCalculatorPanel({
  symbol,
  priceIncrement,
  lastPrice,
  defaultFeeRatePct,
  plannedPosition,
}: Props) {
  const [base, quote] = symbol.split("-");
  const [side, setSide] = useState<TradeSide>("long");
  const [entry, setEntry] = useState<number | null>(null);
  const [typedExit, setTypedExit] = useState<number | null>(null);
  const [exitLive, setExitLive] = useState(true);
  const [sizeMode, setSizeMode] = useState<SizeMode>("qty");
  const [size, setSize] = useState<number | null>(null);
  const [feeRatePct, setFeeRatePct] = useState(defaultFeeRatePct);

  const exit = exitLive ? lastPrice : typedExit;
  const qty = resolveQty(sizeMode, size, entry, feeRatePct);
  const outcome =
    entry !== null && exit !== null && qty !== null
      ? computeTradePnl({ side, entry, exit, qty, feeRatePct })
      : null;
  const price = (value: number) => formatPrice(value, priceIncrement);
  // Scenarios price the drawing's own trade (its side and entry) at the panel's size and fee.
  const plannedQty = plannedPosition
    ? resolveQty(sizeMode, size, plannedPosition.entry, feeRatePct)
    : null;
  const scenario = (planned: PlannedPosition, exitPrice: number) =>
    plannedQty !== null
      ? computeTradePnl({
          side: planned.side,
          entry: planned.entry,
          exit: exitPrice,
          qty: plannedQty,
          feeRatePct,
        })
      : null;

  const fillFromDrawing = (planned: PlannedPosition) => {
    setSide(planned.side);
    setEntry(planned.entry);
    setTypedExit(planned.target);
    setExitLive(false);
  };

  return (
    <section aria-label="Profit and loss calculator" className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3 text-xs">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">P&amp;L calculator</h2>
        <span className="text-[11px] text-muted">{symbol}</span>
      </div>

      <Segmented
        label="Side"
        options={SIDES.map((value) => ({ value, label: value === "long" ? "Long" : "Short" }))}
        value={side}
        onChange={setSide}
      />

      <div className="grid gap-2">
        <NumberInput
          id="pnl-entry"
          label={`Entry (${quote})`}
          value={entry}
          widthClassName="w-24"
          placeholder={lastPrice !== null ? String(lastPrice) : undefined}
          onCommit={(n) => commitPositive(n, setEntry)}
        />
        <div className="flex items-center justify-between gap-2">
          <NumberInput
            id="pnl-exit"
            label={`Exit (${quote})`}
            value={exit}
            widthClassName="w-24"
            onFocus={() => {
              setTypedExit(exit);
              setExitLive(false);
            }}
            onCommit={(n) => commitPositive(n, setTypedExit)}
          />
          <button
            type="button"
            aria-pressed={exitLive}
            aria-label="Use last price as exit"
            disabled={lastPrice === null}
            title="Follow the last price"
            onClick={() => setExitLive(true)}
            className={`rounded border px-1.5 py-0.5 text-[11px] disabled:opacity-40 ${
              exitLive ? "border-foreground bg-foreground text-background" : "border-line text-subtle hover:bg-surface-2 hover:text-foreground"
            }`}
          >
            Live
          </button>
        </div>
        <div className="flex items-center justify-between gap-2">
          <NumberInput
            id="pnl-size"
            label={sizeMode === "qty" ? `Size (${base})` : `Amount (${quote})`}
            value={size}
            widthClassName="w-24"
            onCommit={(n) => commitPositive(n, setSize)}
          />
          <Segmented
            label="Size unit"
            options={[
              { value: "qty", label: base ?? "Qty" },
              { value: "amount", label: quote ?? "Amount" },
            ]}
            value={sizeMode}
            onChange={setSizeMode}
          />
        </div>
        <NumberInput
          id="pnl-fee"
          label="Fee %"
          value={feeRatePct}
          onCommit={(n) => {
            if (!(n >= 0 && n < 100)) return false;
            setFeeRatePct(n);
            return true;
          }}
        />
      </div>

      {plannedPosition && (
        <button
          type="button"
          onClick={() => fillFromDrawing(plannedPosition)}
          className="self-start rounded border border-line px-2 py-1 text-[11px] text-subtle hover:bg-surface-2 hover:text-foreground"
        >
          Fill from selected {plannedPosition.side} position
        </button>
      )}

      <Results outcome={outcome} qty={sizeMode === "amount" ? qty : null} base={base} price={price} />

      {plannedPosition && plannedQty !== null && (
        <dl aria-label="Selected position scenarios" className="grid grid-cols-2 gap-x-2 gap-y-1 border-t border-line pt-2">
          <dt className="text-[11px] text-muted">Selected {plannedPosition.side}</dt>
          <dd className="text-right font-mono text-[11px] text-muted tabular-nums">
            from {price(plannedPosition.entry)}
          </dd>
          <ScenarioRow
            label={`At target ${price(plannedPosition.target)}`}
            outcome={scenario(plannedPosition, plannedPosition.target)}
          />
          <ScenarioRow
            label={`At stop ${price(plannedPosition.stop)}`}
            outcome={scenario(plannedPosition, plannedPosition.stop)}
          />
        </dl>
      )}

      <p className="mt-auto text-[10px] text-muted">Estimate only; fees are a flat % of each side. Not tax advice.</p>
    </section>
  );
});

function resolveQty(mode: SizeMode, size: number | null, entry: number | null, feeRatePct: number): number | null {
  if (size === null) return null;
  if (mode === "qty") return size;
  return entry === null ? null : qtyForAmount(size, entry, feeRatePct);
}

function commitPositive(value: number, set: (n: number) => void): boolean {
  if (!(value > 0)) return false;
  set(value);
  return true;
}

type ResultsProps = {
  readonly outcome: TradeOutcome | null;
  readonly qty: number | null;
  readonly base: string | undefined;
  readonly price: (value: number) => string;
};

function Results({ outcome, qty, base, price }: ResultsProps) {
  if (!outcome) {
    return <p className="rounded bg-surface-2 p-2 text-muted">Enter entry, exit and size to see P&amp;L.</p>;
  }
  if (!outcome.ok) {
    return <p role="alert" className="rounded bg-down-soft p-2 text-down-text">{outcome.error}</p>;
  }
  const { result } = outcome;
  const tone = result.net >= 0 ? "text-up-text" : "text-down-text";
  return (
    <div aria-live="polite" className="grid gap-2">
      <p className="flex items-baseline justify-between">
        <span className="text-subtle">Net P&amp;L</span>
        <span className={`font-mono text-lg font-semibold tabular-nums ${tone}`}>
          {formatChange(result.net)} <span className="text-xs">({formatPercent(result.returnPct)})</span>
        </span>
      </p>
      <dl className="grid grid-cols-2 gap-x-2 gap-y-1">
        {qty !== null && <Row label={`Quantity (${base})`} value={qty.toLocaleString("en-US", { maximumFractionDigits: 8 })} />}
        <Row label="Position value" value={formatPrice(result.notional)} />
        <Row label="Gross P&L" value={formatChange(result.gross)} />
        <Row label="Fees" value={formatPrice(result.fees)} />
        <Row label="Break-even" value={price(result.breakEven)} />
      </dl>
    </div>
  );
}

function Row({ label, value }: { readonly label: string; readonly value: string }) {
  return (
    <>
      <dt className="text-subtle">{label}</dt>
      <dd className="text-right font-mono tabular-nums">{value}</dd>
    </>
  );
}

function ScenarioRow({ label, outcome }: { readonly label: string; readonly outcome: TradeOutcome | null }) {
  const value = outcome?.ok ? formatChange(outcome.result.net) : "—";
  const tone = outcome?.ok ? (outcome.result.net >= 0 ? "text-up-text" : "text-down-text") : "text-muted";
  return (
    <>
      <dt className="text-subtle">{label}</dt>
      <dd className={`text-right font-mono tabular-nums ${tone}`}>{value}</dd>
    </>
  );
}

type SegmentedProps<T extends string> = {
  readonly label: string;
  readonly options: readonly { readonly value: T; readonly label: string }[];
  readonly value: T;
  readonly onChange: (value: T) => void;
};

function Segmented<T extends string>({ label, options, value, onChange }: SegmentedProps<T>) {
  return (
    <div role="group" aria-label={label} className="flex self-start rounded border border-line">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className={`min-w-12 px-2 py-1 text-[11px] ${
            option.value === value ? "bg-foreground text-background" : "text-subtle hover:bg-surface-2 hover:text-foreground"
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
