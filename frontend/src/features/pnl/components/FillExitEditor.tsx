"use client";

import { useState } from "react";

import { NumberInput } from "@/components/ui/NumberInput";
import { toDecimalString } from "@/features/pnl/services/futuresJournalApi";
import type { FuturesFill, FuturesFillChanges } from "@/features/pnl/types/futuresJournal";
import { exitLevelProblem } from "@/features/pnl/utils/recordSize";

type Props = {
  readonly fill: FuturesFill;
  readonly saving: boolean;
  readonly onSave: (changes: FuturesFillChanges) => Promise<void>;
};

/** Inline editor for one fill's take profit / stop loss; both empty removes them. */
export function FillExitEditor({ fill, saving, onSave }: Props) {
  const [takeProfit, setTakeProfit] = useState<number | null>(toNumber(fill.take_profit));
  const [stopLoss, setStopLoss] = useState<number | null>(toNumber(fill.stop_loss));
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
      <div className="flex items-center justify-between gap-2">
        <NumberInput
          id={`edit-tp-${id}`}
          label="Take profit"
          value={takeProfit}
          widthClassName="w-20"
          onCommit={(n) => commitPositive(n, setTakeProfit)}
          onClear={() => setTakeProfit(null)}
        />
        <NumberInput
          id={`edit-sl-${id}`}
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
