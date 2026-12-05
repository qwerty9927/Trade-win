"use client";

import { useState } from "react";

import { FillExitEditor } from "@/features/pnl/components/FillExitEditor";
import type { FuturesFill, FuturesFillChanges } from "@/features/pnl/types/futuresJournal";
import { visibleFills } from "@/features/pnl/utils/fillHistory";

type Props = {
  readonly fills: readonly FuturesFill[];
  readonly saving: boolean;
  readonly price: (value: string) => string;
  readonly onReverse: (fill: FuturesFill) => Promise<boolean>;
  readonly onUpdate: (tradeId: string, changes: FuturesFillChanges) => Promise<boolean>;
};

const SHOWN_FILLS = 10;
const ROW_BUTTON =
  "shrink-0 rounded border border-line px-1.5 py-0.5 text-[10px] text-subtle hover:bg-surface-2 hover:text-foreground disabled:opacity-40";

/** Your latest futures fills: show/hide each position box, edit TP/SL, or remove the fill. */
export function FillHistory({ fills, saving, price, onReverse, onUpdate }: Props) {
  const [confirming, setConfirming] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const shown = visibleFills(fills).slice(0, SHOWN_FILLS);
  if (shown.length === 0) return null;

  return (
    <ul aria-label="Recorded fills" className="grid gap-2">
      {shown.map((fill) => {
        const hasLevels = fill.take_profit !== null && fill.stop_loss !== null;
        return (
          <li key={fill.trade_id} className="grid gap-1 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono tabular-nums">
                <span className={fill.side === "BUY" ? "text-up-text" : "text-down-text"}>
                  {fill.side === "BUY" ? "Buy" : "Sell"}
                </span>{" "}
                {fill.size} @ {price(fill.price)} · {fill.leverage}×
                <span className="block text-[10px] text-muted">
                  {hasLevels ? `TP ${price(fill.take_profit ?? "")} · SL ${price(fill.stop_loss ?? "")}` : "No TP/SL"}
                  {" · "}
                  {new Date(fill.trade_time).toLocaleString()}
                </span>
              </span>
              <span className="flex shrink-0 gap-1">
                {hasLevels && (
                  <button
                    type="button"
                    disabled={saving}
                    aria-pressed={fill.show_on_chart}
                    aria-label={fill.show_on_chart ? "Hide position on chart" : "Show position on chart"}
                    title={fill.show_on_chart ? "Hide position on chart" : "Show position on chart"}
                    onClick={() => void onUpdate(fill.trade_id, { show_on_chart: !fill.show_on_chart })}
                    className={ROW_BUTTON}
                  >
                    <EyeIcon open={fill.show_on_chart} />
                  </button>
                )}
                <button
                  type="button"
                  disabled={saving}
                  aria-expanded={editing === fill.trade_id}
                  onClick={() => setEditing(editing === fill.trade_id ? null : fill.trade_id)}
                  className={ROW_BUTTON}
                >
                  Edit
                </button>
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
                  className={ROW_BUTTON}
                >
                  {confirming === fill.trade_id ? "Confirm remove" : "Remove"}
                </button>
              </span>
            </div>
            {editing === fill.trade_id && (
              <FillExitEditor
                fill={fill}
                saving={saving}
                onSave={async (changes) => {
                  const saved = await onUpdate(fill.trade_id, changes);
                  if (saved) setEditing(null);
                }}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

function EyeIcon({ open }: { readonly open: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.4">
      <path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8 12.1 12.5 8 12.5 1.5 8 1.5 8Z" />
      <circle cx="8" cy="8" r="2" />
      {!open && <path d="M2.5 13.5 13.5 2.5" />}
    </svg>
  );
}
