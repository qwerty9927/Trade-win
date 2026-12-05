"use client";

import { useState } from "react";

import type { FuturesFill } from "@/features/pnl/types/futuresJournal";
import { visibleFills } from "@/features/pnl/utils/fillHistory";

type Props = {
  readonly fills: readonly FuturesFill[];
  readonly saving: boolean;
  readonly price: (value: string) => string;
  readonly onReverse: (fill: FuturesFill) => Promise<boolean>;
};

const SHOWN_FILLS = 10;

/** Your latest futures fills; Remove records a reversal after a second click to confirm. */
export function FillHistory({ fills, saving, price, onReverse }: Props) {
  const [confirming, setConfirming] = useState<string | null>(null);
  const shown = visibleFills(fills).slice(0, SHOWN_FILLS);
  if (shown.length === 0) return null;

  return (
    <ul aria-label="Recorded fills" className="grid gap-1">
      {shown.map((fill) => (
        <li key={fill.trade_id} className="flex items-center justify-between gap-2 text-[11px]">
          <span className="font-mono tabular-nums">
            <span className={fill.side === "BUY" ? "text-up-text" : "text-down-text"}>
              {fill.side === "BUY" ? "Buy" : "Sell"}
            </span>{" "}
            {fill.size} @ {price(fill.price)} · {fill.leverage}×
            <span className="block text-[10px] text-muted">{new Date(fill.trade_time).toLocaleString()}</span>
          </span>
          <button
            type="button"
            disabled={saving}
            onClick={() => {
              if (confirming !== fill.trade_id) {
                setConfirming(fill.trade_id);
                return;
              }
              setConfirming(null);
              void onReverse(fill);
            }}
            onBlur={() => setConfirming(null)}
            className="shrink-0 rounded border border-line px-1.5 py-0.5 text-[10px] text-subtle hover:bg-surface-2 hover:text-foreground disabled:opacity-40"
          >
            {confirming === fill.trade_id ? "Confirm remove" : "Remove"}
          </button>
        </li>
      ))}
    </ul>
  );
}
