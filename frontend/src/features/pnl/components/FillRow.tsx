"use client";

import { FillExitEditor } from "@/features/pnl/components/FillExitEditor";
import type { FuturesFill, FuturesFillChanges } from "@/features/pnl/types/futuresJournal";
import { exitPnl } from "@/features/pnl/utils/exitPnl";
import { formatQuantity } from "@/features/pnl/utils/recordSize";
import { formatChange } from "@/lib/utils/format";

type Props = {
  readonly fill: FuturesFill;
  readonly base: string | undefined;
  readonly quote: string | undefined;
  readonly saving: boolean;
  readonly editing: boolean;
  readonly confirmingRemove: boolean;
  readonly price: (value: string) => string;
  readonly onToggleEdit: () => void;
  readonly onRemoveClick: () => void;
  readonly onRemoveBlur: () => void;
  readonly onUpdate: (changes: FuturesFillChanges) => Promise<void>;
};

const TIME_FORMAT: Intl.DateTimeFormatOptions = {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
};
const ICON_BUTTON =
  "grid h-6 w-6 place-items-center rounded text-subtle hover:bg-surface-3 hover:text-foreground disabled:opacity-40";
const NO_LEVEL = "—";

/** One recorded fill as a compact card: side and size, its levels, time and actions. */
export function FillRow({
  fill,
  base,
  quote,
  saving,
  editing,
  confirmingRemove,
  price,
  onToggleEdit,
  onRemoveClick,
  onRemoveBlur,
  onUpdate,
}: Props) {
  const buy = fill.side === "BUY";
  const hasLevels = fill.take_profit !== null && fill.stop_loss !== null;
  const hidden = hasLevels && !fill.show_on_chart;
  const pnl = exitPnl(fill);
  const eyeLabel = fill.show_on_chart ? "Hide position on chart" : "Show position on chart";

  return (
    <li className="grid gap-1.5 rounded border border-line bg-surface-2 px-2 py-1.5 text-[11px]">
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1.5">
          <span
            className={`rounded px-1.5 py-px text-[10px] font-semibold uppercase ${
              buy ? "bg-up-soft text-up-text" : "bg-down-soft text-down-text"
            }`}
          >
            {buy ? "Buy" : "Sell"}
          </span>
          <span className="truncate font-mono tabular-nums" title={fill.size}>
            {formatQuantity(fill.size)} {base}
          </span>
          <span className="shrink-0 text-muted">{fill.leverage}×</span>
        </span>
        <span className="flex shrink-0 items-center">
          {hasLevels && (
            <button
              type="button"
              disabled={saving}
              aria-pressed={fill.show_on_chart}
              aria-label={eyeLabel}
              title={eyeLabel}
              onClick={() => void onUpdate({ show_on_chart: !fill.show_on_chart })}
              className={ICON_BUTTON}
            >
              <EyeIcon open={fill.show_on_chart} />
            </button>
          )}
          <button
            type="button"
            disabled={saving}
            aria-expanded={editing}
            aria-label="Edit take profit and stop loss"
            title="Edit take profit and stop loss"
            onClick={onToggleEdit}
            className={`${ICON_BUTTON} ${editing ? "bg-surface-3 text-foreground" : ""}`}
          >
            <PencilIcon />
          </button>
          {confirmingRemove ? (
            <button
              type="button"
              disabled={saving}
              onClick={onRemoveClick}
              onBlur={onRemoveBlur}
              className="ml-0.5 h-6 rounded bg-down-soft px-1.5 text-[10px] font-medium text-down-text disabled:opacity-40"
            >
              Remove?
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              aria-label="Remove fill"
              title="Remove fill"
              onClick={onRemoveClick}
              className={`${ICON_BUTTON} hover:text-down-text`}
            >
              <TrashIcon />
            </button>
          )}
        </span>
      </div>

      <dl className={`grid grid-cols-3 gap-1 ${hidden ? "opacity-50" : ""}`}>
        <Level label="Entry" value={price(fill.price)} />
        <Level label="TP" value={levelText(fill.take_profit, price)} tone="text-up-text" pnl={pnl.takeProfit} quote={quote} />
        <Level label="SL" value={levelText(fill.stop_loss, price)} tone="text-down-text" pnl={pnl.stopLoss} quote={quote} />
      </dl>

      <time dateTime={fill.trade_time} className="text-[10px] text-muted">
        {new Date(fill.trade_time).toLocaleString(undefined, TIME_FORMAT)}
        {hidden && " · hidden on chart"}
      </time>

      {editing && <FillExitEditor fill={fill} quote={quote} saving={saving} onSave={onUpdate} />}
    </li>
  );
}

type LevelProps = {
  readonly label: string;
  readonly value: string;
  readonly tone?: string;
  /** P&L if price reaches this level; omitted for the entry. */
  readonly pnl?: number | null;
  readonly quote?: string;
};

function Level({ label, value, tone = "", pnl = null, quote }: LevelProps) {
  return (
    <div className="min-w-0">
      <dt className="text-[10px] text-muted">{label}</dt>
      <dd className={`truncate font-mono tabular-nums ${value === NO_LEVEL ? "text-muted" : tone}`}>{value}</dd>
      {pnl !== null && (
        <dd className={`truncate font-mono text-[10px] tabular-nums ${tone}`} title={`P&L if price reaches ${label}, before fees`}>
          {formatChange(pnl)} {quote}
        </dd>
      )}
    </div>
  );
}

function levelText(value: string | null, price: (value: string) => string): string {
  return value === null ? NO_LEVEL : price(value);
}

function EyeIcon({ open }: { readonly open: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.4">
      <path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8 12.1 12.5 8 12.5 1.5 8 1.5 8Z" />
      <circle cx="8" cy="8" r="2" />
      {!open && <path d="M2.5 13.5 13.5 2.5" />}
    </svg>
  );
}

function PencilIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.4">
      <path d="M10.5 2.5 13.5 5.5 5.5 13.5H2.5V10.5Z" />
      <path d="M9 4 12 7" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.4">
      <path d="M2.5 4.5h11M6 4.5V3h4v1.5M4 4.5l.7 9h6.6l.7-9" />
    </svg>
  );
}
