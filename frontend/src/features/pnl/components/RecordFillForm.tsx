"use client";

import { useState } from "react";

import { NumberInput } from "@/components/ui/NumberInput";
import { QuantityRow, Segmented } from "@/features/pnl/components/PanelControls";
import type { FillSide, FuturesFillInput } from "@/features/pnl/types/futuresJournal";
import { MAX_LEVERAGE } from "@/features/pnl/utils/futuresPnl";
import { type SizeUnit, exitLevelProblem, quantityFor } from "@/features/pnl/utils/recordSize";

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
  const [unit, setUnit] = useState<SizeUnit>("base");
  const [size, setSize] = useState<number | null>(null);
  const [fee, setFee] = useState(0);
  const [leverage, setLeverage] = useState(defaultLeverage);
  const [takeProfit, setTakeProfit] = useState<number | null>(null);
  const [stopLoss, setStopLoss] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const fillPrice = price ?? lastPrice;
  const qty = quantityFor(unit, size, fillPrice, leverage);
  const unitOptions = [
    { value: "base" as const, label: base ?? "Qty" },
    { value: "margin" as const, label: quote ?? "Margin" },
  ];

  // Inputs commit on blur, so the button stays enabled and checks the fields when clicked.
  const submit = async () => {
    const missing = findProblem(side, fillPrice, qty, takeProfit, stopLoss);
    setProblem(missing);
    if (missing !== null || fillPrice === null || qty === null) return;
    const recorded = await onRecord({
      side,
      price: fillPrice,
      size: qty,
      fee,
      leverage,
      time: new Date(),
      takeProfit,
      stopLoss,
    });
    if (!recorded) return;
    setPrice(null);
    setSize(null);
    setFee(0);
    setTakeProfit(null);
    setStopLoss(null);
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
        suggestion={lastPrice}
        onCommit={(n) => commitPositive(n, setPrice)}
        onClear={() => setPrice(null)}
      />
      <div className="flex items-center justify-between gap-2">
        <NumberInput
          id="fill-size"
          label={unit === "base" ? `Size (${base})` : `Margin (${quote})`}
          value={size}
          widthClassName="w-24"
          onCommit={(n) => commitPositive(n, setSize)}
        />
        <Segmented label="Fill size unit" options={unitOptions} value={unit} onChange={setUnit} />
      </div>
      {unit === "margin" && qty !== null && (
        <dl className="grid grid-cols-2 gap-x-2">
          <QuantityRow qty={qty} base={base} />
        </dl>
      )}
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
      <div className="flex items-center justify-between gap-2">
        <NumberInput
          id="fill-take-profit"
          label="Take profit"
          value={takeProfit}
          widthClassName="w-20"
          onCommit={(n) => commitPositive(n, setTakeProfit)}
          onClear={() => setTakeProfit(null)}
        />
        <NumberInput
          id="fill-stop-loss"
          label="Stop loss"
          value={stopLoss}
          widthClassName="w-20"
          onCommit={(n) => commitPositive(n, setStopLoss)}
          onClear={() => setStopLoss(null)}
        />
      </div>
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
        Saves a trade you already made to your journal, timed now. Nothing is sent to an exchange.
        Empty price uses the last price; press Tab in it to fill that price in. Take profit and stop loss are optional and draw a position
        box on the chart.
      </p>
    </div>
  );
}

function findProblem(
  side: FillSide,
  price: number | null,
  qty: number | null,
  takeProfit: number | null,
  stopLoss: number | null,
): string | null {
  if (price === null) return "Enter the fill price (no live price yet).";
  if (qty === null) return "Enter the fill size.";
  return exitLevelProblem(side, price, takeProfit, stopLoss);
}

function commitPositive(value: number, set: (n: number) => void): boolean {
  if (!(value > 0)) return false;
  set(value);
  return true;
}
