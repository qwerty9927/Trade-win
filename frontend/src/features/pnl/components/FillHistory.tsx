"use client";

import { useState } from "react";

import { FillRow } from "@/features/pnl/components/FillRow";
import type { FuturesFill, FuturesFillChanges } from "@/features/pnl/types/futuresJournal";
import { visibleFills } from "@/features/pnl/utils/fillHistory";

type Props = {
  readonly fills: readonly FuturesFill[];
  readonly base: string | undefined;
  readonly quote: string | undefined;
  readonly saving: boolean;
  readonly price: (value: string) => string;
  readonly onReverse: (fill: FuturesFill) => Promise<boolean>;
  readonly onUpdate: (tradeId: string, changes: FuturesFillChanges) => Promise<boolean>;
};

const SHOWN_FILLS = 10;

/** Your latest futures fills: show/hide each position box, edit TP/SL, or remove the fill. */
export function FillHistory({ fills, base, quote, saving, price, onReverse, onUpdate }: Props) {
  const [confirming, setConfirming] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const shown = visibleFills(fills).slice(0, SHOWN_FILLS);
  if (shown.length === 0) return null;

  const remove = (fill: FuturesFill) => {
    if (confirming !== fill.trade_id) {
      setConfirming(fill.trade_id);
      return;
    }

    setConfirming(null);
    void onReverse(fill);
  };

  const update = async (tradeId: string, changes: FuturesFillChanges) => {
    const saved = await onUpdate(tradeId, changes);
    if (saved && changes.show_on_chart === undefined) setEditing(null);
  };

  return (
    <section aria-labelledby="recorded-fills" className="grid gap-1.5">
      <h3 id="recorded-fills" className="text-[11px] font-medium text-subtle">
        Recorded fills
      </h3>
      <ul aria-label="Recorded fills" className="grid gap-1.5">
        {shown.map((fill) => (
          <FillRow
            key={fill.trade_id}
            fill={fill}
            base={base}
            quote={quote}
            saving={saving}
            editing={editing === fill.trade_id}
            confirmingRemove={confirming === fill.trade_id}
            price={price}
            onToggleEdit={() => setEditing(editing === fill.trade_id ? null : fill.trade_id)}
            onRemoveClick={() => remove(fill)}
            onRemoveBlur={() => setConfirming(null)}
            onUpdate={(changes) => update(fill.trade_id, changes)}
          />
        ))}
      </ul>
    </section>
  );
}
