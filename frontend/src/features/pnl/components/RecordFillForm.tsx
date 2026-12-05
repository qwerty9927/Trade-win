"use client";

import { useState } from "react";

import { NumberInput } from "@/components/ui/NumberInput";
import { Segmented } from "@/features/pnl/components/PanelControls";
import type { FillSide, FuturesFillInput } from "@/features/pnl/types/futuresJournal";
import { MAX_LEVERAGE } from "@/features/pnl/utils/futuresPnl";

type Props = {
  readonly base: string | undefined;
  readonly quote: string | undefined;
  readonly lastPrice: number | null;
  readonly defaultLeverage: number;
  readonly saving: boolean;
  readonly onRecord: (input: Omit<FuturesFillInput, "productId">) => Promise<boolean>;
};

const SIDES: readonly { readonly value: FillSide; readonly label: string }[] = [
  { value: "BUY", label: "Buy / Long" },
  { value: "SELL", label: "Sell / Short" },
];

/** Form to record a futures fill you already made elsewhere. Nothing is sent to an exchange. */
export function RecordFillForm({ base, quote, lastPrice, defaultLeverage, saving, onRecord }: Props) {
  const [side, setSide] = useState<FillSide>("BUY");
  const [price, setPrice] = useState<number | null>(null);
  const [size, setSize] = useState<number | null>(null);
  const [fee, setFee] = useState(0);
  const [leverage, setLeverage] = useState(defaultLeverage);
  const [filledAt, setFilledAt] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  const fillPrice = price ?? lastPrice;
  const time = filledAt === "" ? null : new Date(filledAt);
  const timeValid = time === null || !Number.isNaN(time.getTime());

  // Inputs commit on blur, so the button stays enabled and checks the fields when clicked.
  const submit = async () => {
    const missing = findMissing(fillPrice, size, timeValid);
    setProblem(missing);
    if (missing !== null || fillPrice === null || size === null) return;
    const recorded = await onRecord({ side, price: fillPrice, size, fee, leverage, time: time ?? new Date() });
    if (!recorded) return;
    setPrice(null);
    setSize(null);
    setFee(0);
    setFilledAt("");
  };

  return (
    <div aria-label="Record a futures fill" role="group" className="grid gap-2">
      <Segmented label="Fill side" options={SIDES} value={side} onChange={setSide} />
      <NumberInput
        id="fill-price"
        label={`Price (${quote})`}
        value={price}
        widthClassName="w-24"
        placeholder={lastPrice !== null ? `${lastPrice} (last)` : undefined}
        onCommit={(n) => commitPositive(n, setPrice)}
      />
      <NumberInput
        id="fill-size"
        label={`Size (${base})`}
        value={size}
        widthClassName="w-24"
        onCommit={(n) => commitPositive(n, setSize)}
      />
      <div className="flex items-center justify-between gap-2">
        <NumberInput
          id="fill-fee"
          label={`Fee (${quote})`}
          value={fee}
          onCommit={(n) => {
            if (!(n >= 0)) return false;
            setFee(n);
            return true;
          }}
        />
        <NumberInput
          id="fill-leverage"
          label="Leverage ×"
          value={leverage}
          widthClassName="w-12"
          onCommit={(n) => {
            if (!(Number.isInteger(n) && n >= 1 && n <= MAX_LEVERAGE)) return false;
            setLeverage(n);
            return true;
          }}
        />
      </div>
      <label htmlFor="fill-time" className="flex items-center justify-between gap-1 text-[11px] text-subtle">
        Filled at
        <input
          id="fill-time"
          type="datetime-local"
          step="1"
          value={filledAt}
          aria-invalid={!timeValid}
          onChange={(event) => setFilledAt(event.target.value)}
          className="rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-[11px] text-foreground outline-none focus:border-foreground"
        />
      </label>
      <button
        type="button"
        disabled={saving}
        onClick={() => void submit()}
        className="rounded border border-foreground bg-foreground px-2 py-1 text-[11px] font-medium text-background disabled:opacity-40"
      >
        {saving ? "Saving…" : "Record fill"}
      </button>
      {problem && (
        <p role="alert" className="text-[11px] text-down-text">
          {problem}
        </p>
      )}
      <p className="text-[10px] text-muted">
        Saves a trade you already made to your journal. Nothing is sent to an exchange. Empty price uses
        the last price; empty time means now.
      </p>
    </div>
  );
}

function commitPositive(value: number, set: (n: number) => void): boolean {
  if (!(value > 0)) return false;
  set(value);
  return true;
}

function findMissing(price: number | null, size: number | null, timeValid: boolean): string | null {
  if (price === null) return "Enter the fill price (no live price yet).";
  if (size === null) return "Enter the fill size.";
  if (!timeValid) return "Enter a valid fill time.";
  return null;
}
