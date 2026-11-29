import { formatPercent, trendOf } from "@/lib/market/format";

const TONE = {
  up: "bg-up-soft text-up-text",
  down: "bg-down-soft text-down-text",
  flat: "bg-surface-2 text-muted",
} as const;

const ARROW = { up: "▲ ", down: "▼ ", flat: "" } as const;

type Props = {
  /** Percent change, e.g. "-0.92". */
  readonly percent: string;
  /** Optional absolute change shown before the percent, e.g. "-553.00". */
  readonly change?: string;
};

/** Green/red pill for a 24h change: "▼ -553.00 (-0.92%)" or just "-0.92%". */
export function ChangeBadge({ percent, change }: Props) {
  const trend = trendOf(percent);
  const text = change
    ? `${ARROW[trend]}${change} (${formatPercent(percent)})`
    : formatPercent(percent);
  return (
    <span
      className={`inline-flex rounded px-1.5 py-0.5 font-mono text-[11px] tabular-nums ${TONE[trend]}`}
    >
      {text}
    </span>
  );
}
