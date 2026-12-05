"use client";

import { CoinIcon } from "@/components/ui/CoinIcon";
import { IntervalSelector } from "@/features/chart/components/header/IntervalSelector";
import { LiveStatus } from "@/features/chart/components/header/LiveStatus";
import { TimeZoneSelector } from "@/features/chart/components/header/TimeZoneSelector";
import type { LiveStatus as FeedStatus } from "@/features/chart/hooks/useLiveFeed";
import type { TimeZoneChoice } from "@/features/chart/utils/timeZone";
import type { Interval } from "@/lib/market/intervals";

type Props = {
  readonly symbol: string;
  readonly interval: Interval;
  readonly feedStatus: FeedStatus;
  /** Seconds until the next reconnect attempt, when known. */
  readonly retryIn: number | null;
  readonly onOpenPicker: () => void;
  readonly onSelectInterval: (next: Interval) => void;
  readonly timeZone: TimeZoneChoice;
  readonly onSelectTimeZone: (next: TimeZoneChoice) => void;
  readonly onReload: () => void;
};

/** Top toolbar: pair picker button, interval and time zone selectors, live status and history reload. */
export function ChartHeader({
  symbol,
  interval,
  feedStatus,
  retryIn,
  onOpenPicker,
  onSelectInterval,
  timeZone,
  onSelectTimeZone,
  onReload,
}: Props) {
  return (
    <header className="flex h-10 shrink-0 items-center gap-2 border-b border-line bg-background px-2">
      <button
        type="button"
        onClick={onOpenPicker}
        aria-haspopup="dialog"
        className="flex items-center gap-1.5 rounded px-2 py-1 text-xs hover:bg-surface-2"
      >
        <CoinIcon code={symbol.split("-")[0]} />
        <span className="font-semibold">{symbol}</span>
        <span className="text-muted">Coinbase</span>
        <span aria-hidden className="ml-1 rounded border border-line px-1 text-[10px] text-muted">
          /
        </span>
      </button>
      <span aria-hidden className="h-5 w-px bg-line" />
      <IntervalSelector value={interval} onChange={onSelectInterval} />
      <span aria-hidden className="h-5 w-px bg-line" />
      <TimeZoneSelector value={timeZone} onChange={onSelectTimeZone} />
      <span className="ml-auto" />
      <LiveStatus status={feedStatus} retryIn={retryIn} />
      <button
        type="button"
        onClick={onReload}
        aria-label="Reload history"
        className="rounded px-2 py-1 text-xs text-muted hover:bg-surface-2 hover:text-foreground"
      >
        ⟳
      </button>
    </header>
  );
}
