"use client";

import { type KeyboardEvent, useEffect, useRef } from "react";

import { nextRadioIndex } from "@/features/chart/utils/radioKeys";
import { scrollLeftToReveal } from "@/features/chart/utils/revealScroll";
import { INTERVALS, type Interval, intervalLabel } from "@/lib/market/intervals";

type Props = {
  readonly value: Interval;
  readonly onChange: (interval: Interval) => void;
};

/**
 * Segmented control: 1m 5m 15m 1h 6h 1D. A radio group with a roving tabindex, so Tab
 * lands on the selected interval and the arrow keys change it. On narrow screens the
 * group scrolls sideways instead of pushing the rest of the toolbar off-screen.
 */
export function IntervalSelector({ value, onChange }: Props) {
  const groupRef = useRef<HTMLDivElement>(null);
  const buttonsRef = useRef<(HTMLButtonElement | null)[]>([]);

  // Keep the selected interval visible when the group is scrolled on narrow screens,
  // including when its neighbours (e.g. the live status chip) change width.
  useEffect(() => {
    const group = groupRef.current;
    const active = buttonsRef.current[INTERVALS.indexOf(value)];
    if (!group || !active) return;
    const reveal = () => {
      group.scrollLeft = scrollLeftToReveal(
        { scrollLeft: group.scrollLeft, width: group.clientWidth },
        { left: active.offsetLeft, width: active.offsetWidth },
      );
    };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(group);
    return () => observer.disconnect();
  }, [value]);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = nextRadioIndex(INTERVALS.indexOf(value), INTERVALS.length, event.key);
    if (next === null) return;
    event.preventDefault();
    onChange(INTERVALS[next]);
    buttonsRef.current[next]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label="Candle interval"
      ref={groupRef}
      onKeyDown={handleKeyDown}
      className="relative flex min-w-0 items-center gap-0.5 overflow-x-auto rounded-md bg-surface p-0.5 [scrollbar-width:none]"
    >
      {INTERVALS.map((interval, index) => {
        const isActive = interval === value;
        return (
          <button
            key={interval}
            ref={(node) => {
              buttonsRef.current[index] = node;
            }}
            type="button"
            role="radio"
            aria-checked={isActive}
            tabIndex={isActive ? 0 : -1}
            onClick={() => onChange(interval)}
            className={`shrink-0 rounded px-1.5 py-1 text-xs font-medium transition-colors sm:px-2 ${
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
