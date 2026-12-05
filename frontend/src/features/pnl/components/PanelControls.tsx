"use client";

import { formatChange } from "@/lib/utils/format";

const QTY_DECIMALS = 8;

type RowProps = {
  readonly label: string;
  readonly value: string;
  readonly tone?: string;
};

/** One label/value pair of a results `<dl>`. */
export function Row({ label, value, tone }: RowProps) {
  return (
    <>
      <dt className="text-subtle">{label}</dt>
      <dd className={`text-right font-mono tabular-nums ${tone ?? ""}`}>{value}</dd>
    </>
  );
}

type QuantityRowProps = {
  readonly qty: number;
  readonly base: string | undefined;
};

/** The base-asset quantity a quote amount or margin works out to. */
export function QuantityRow({ qty, base }: QuantityRowProps) {
  return <Row label={`Quantity (${base})`} value={qty.toLocaleString("en-US", { maximumFractionDigits: QTY_DECIMALS })} />;
}

type ScenarioRowProps = {
  readonly label: string;
  /** Net P&L of the scenario, or null when it can't be priced. */
  readonly net: number | null;
};

export function ScenarioRow({ label, net }: ScenarioRowProps) {
  const tone = net === null ? "text-muted" : net >= 0 ? "text-up-text" : "text-down-text";
  return <Row label={label} value={net === null ? "—" : formatChange(net)} tone={tone} />;
}

type ResultNoticeProps = {
  /** Why the trade can't be priced; null when it simply isn't filled in yet. */
  readonly error: string | null;
};

/** Stands in for the results while the trade is incomplete or invalid. */
export function ResultNotice({ error }: ResultNoticeProps) {
  if (error === null) {
    return <p className="rounded bg-surface-2 p-2 text-muted">Enter entry, exit and size to see P&amp;L.</p>;
  }
  return <p role="alert" className="rounded bg-down-soft p-2 text-down-text">{error}</p>;
}

type SegmentedProps<T extends string> = {
  readonly label: string;
  readonly options: readonly { readonly value: T; readonly label: string }[];
  readonly value: T;
  readonly onChange: (value: T) => void;
};

export function Segmented<T extends string>({ label, options, value, onChange }: SegmentedProps<T>) {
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
