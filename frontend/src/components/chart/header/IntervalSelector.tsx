"use client";

import { INTERVALS, type Interval, intervalLabel } from "@/lib/market/intervals";

type Props = {
  readonly value: Interval;
  readonly onChange: (interval: Interval) => void;
};

/** Segmented control: 1m 5m 15m 1h 6h 1D. */
export function IntervalSelector({ value, onChange }: Props) {
  return (
    <div
      role="radiogroup"
      aria-label="Candle interval"
      className="flex items-center gap-0.5 rounded-md bg-surface p-0.5"
    >
      {INTERVALS.map((interval) => {
        const isActive = interval === value;
        return (
          <button
            key={interval}
            type="button"
            role="radio"
            aria-checked={isActive}
            onClick={() => onChange(interval)}
            className={`rounded px-2 py-1 text-xs font-medium transition-colors ${
              isActive ? "bg-surface-3 text-foreground" : "text-muted hover:text-foreground"
            }`}
          >
            {intervalLabel(interval)}
          </button>
        );
      })}
    </div>
  );
}
