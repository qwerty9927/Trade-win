"use client";

import { useState } from "react";

import { NumberInput } from "@/components/ui/NumberInput";
import { toDecimalString } from "@/features/pnl/services/futuresJournalApi";
import type { FuturesFill, FuturesFillChanges } from "@/features/pnl/types/futuresJournal";
import { pnlAtLevel } from "@/features/pnl/utils/exitPnl";
import { exitLevelProblem } from "@/features/pnl/utils/recordSize";
import { formatChange } from "@/lib/utils/format";

type Props = {
  readonly fill: FuturesFill;
  readonly quote: string | undefined;
  readonly saving: boolean;
  readonly onSave: (changes: FuturesFillChanges) => Promise<void>;
};

/** Inline editor for one fill's take profit / stop loss; both empty removes them. */
export function FillExitEditor({ fill, quote, saving, onSave }: Props) {
  const [takeProfit, setTakeProfit] = useState<number | null>(toNumber(fill.take_profit));
  const [stopLoss, setStopLoss] = useState<number | null>(toNumber(fill.stop_loss));
  // What is typed right now, so the USD at each level updates on every keystroke.
  const [typedTakeProfit, setTypedTakeProfit] = useState<number | null>(takeProfit);
  const [typedStopLoss, setTypedStopLoss] = useState<number | null>(stopLoss);
  const [problem, setProblem] = useState<string | null>(null);
  const id = fill.trade_id.replace(/[^\w-]/g, "_");

  const save = async () => {
    const found = exitLevelProblem(fill.side, Number(fill.price), takeProfit, stopLoss);
    setProblem(found);
    if (found !== null) return;
    await onSave(
      takeProfit === null || stopLoss === null
        ? { clear_exit_levels: true }
        : { take_profit: toDecimalString(takeProfit), stop_loss: toDecimalString(stopLoss) },
    );
  };

  return (
    <div className="grid gap-1 rounded bg-surface-2 p-2">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="grid gap-0.5">
          <NumberInput
            id={`edit-tp-${id}`}
            label="Take profit"
            value={takeProfit}
            widthClassName="w-20"
            onDraftChange={setTypedTakeProfit}
            onCommit={(n) => commitPositive(n, setTakeProfit)}
            onClear={() => setTakeProfit(null)}
          />
          <LivePnl pnl={pnlAtLevel(fill, typedTakeProfit)} quote={quote} />
        </div>
        <div className="grid gap-0.5">
          <NumberInput
            id={`edit-sl-${id}`}
            label="Stop loss"
            value={stopLoss}
            widthClassName="w-20"
            onDraftChange={setTypedStopLoss}
            onCommit={(n) => commitPositive(n, setStopLoss)}
            onClear={() => setStopLoss(null)}
          />
          <LivePnl pnl={pnlAtLevel(fill, typedStopLoss)} quote={quote} />
        </div>
      </div>
      <button
        type="button"
        disabled={saving}
        onClick={() => void save()}
        className="justify-self-end rounded border border-line px-2 py-0.5 text-[10px] text-foreground hover:bg-surface disabled:opacity-40"
      >
        Save TP/SL
      </button>
      {problem && (
        <p role="alert" className="text-[11px] text-down-text">
          {problem}
        </p>
      )}
    </div>
  );
}

type LivePnlProps = {
  readonly pnl: number | null;
  readonly quote: string | undefined;
};

/** USD made or lost if price reaches the typed level, before fees. */
function LivePnl({ pnl, quote }: LivePnlProps) {
  if (pnl === null) return <span aria-hidden="true" className="h-3.5" />;

  const tone = pnl >= 0 ? "text-up-text" : "text-down-text";
  return (
    <output aria-live="polite" className={`text-right font-mono text-[10px] tabular-nums ${tone}`}>
      {formatChange(pnl)} {quote}
    </output>
  );
}

function toNumber(value: string | null): number | null {
  if (value === null) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function commitPositive(value: number, set: (n: number) => void): boolean {
  if (!(value > 0)) return false;
  set(value);
  return true;
}
