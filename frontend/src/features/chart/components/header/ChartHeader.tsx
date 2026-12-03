"use client";

import { CoinIcon } from "@/components/ui/CoinIcon";
import { IntervalSelector } from "@/features/chart/components/header/IntervalSelector";
import { LiveStatus } from "@/features/chart/components/header/LiveStatus";
import type { LiveStatus as FeedStatus } from "@/features/chart/hooks/useLiveFeed";
import type { Interval } from "@/lib/market/intervals";

type Props = {
  readonly symbol: string;
  readonly interval: Interval;
  readonly feedStatus: FeedStatus;
  /** Seconds until the next reconnect attempt, when known. */
  readonly retryIn: number | null;
  readonly onOpenPicker: () => void;
  readonly onSelectInterval: (next: Interval) => void;
  readonly onReload: () => void;
};

/** Top toolbar: pair picker button, interval selector, live status and history reload. */
export function ChartHeader({
  symbol,
  interval,
  feedStatus,
  retryIn,
  onOpenPicker,
  onSelectInterval,
  onReload,
}: Props) {
  return (
    <header className="flex h-10 min-w-0 shrink-0 items-center gap-1.5 border-b border-line bg-background px-2 sm:gap-2">
      <button
        type="button"
        onClick={onOpenPicker}
        aria-haspopup="dialog"
        aria-label={`Change market (${symbol} on Coinbase)`}
        className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded px-1.5 py-1 text-xs hover:bg-surface-2 sm:px-2"
      >
        <CoinIcon code={symbol.split("-")[0]} />
        <span className="font-semibold">{symbol}</span>
        <span className="hidden text-muted sm:inline">Coinbase</span>
        <span
          aria-hidden
          className="ml-1 hidden rounded border border-line px-1 text-[10px] text-muted sm:inline"
        >
          /
        </span>
      </button>
      <span aria-hidden className="h-5 w-px shrink-0 bg-line" />
      <IntervalSelector value={interval} onChange={onSelectInterval} />
      <div className="ml-auto flex shrink-0 items-center gap-1">
        <LiveStatus status={feedStatus} retryIn={retryIn} />
        <button
          type="button"
          onClick={onReload}
          aria-label="Reload history"
          title="Reload history"
          className="rounded px-2 py-1 text-xs text-muted hover:bg-surface-2 hover:text-foreground"
        >
          <span aria-hidden>⟳</span>
        </button>
      </div>
    </header>
  );
}
