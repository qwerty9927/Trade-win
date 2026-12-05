"use client";

import {
  COMMON_TIME_ZONES,
  LOCAL_TIME_ZONE,
  type TimeZoneChoice,
  timeZoneOptionLabel,
} from "@/features/chart/utils/timeZone";

const CHOICES: readonly TimeZoneChoice[] = [LOCAL_TIME_ZONE, ...COMMON_TIME_ZONES];

type Props = {
  readonly value: TimeZoneChoice;
  readonly onChange: (next: TimeZoneChoice) => void;
};

/** Drop-down of the zones the chart labels its times in. */
export function TimeZoneSelector({ value, onChange }: Props) {
  const choices = CHOICES.includes(value) ? CHOICES : [...CHOICES, value];
  return (
    <select
      aria-label="Chart time zone"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className="rounded bg-surface px-1.5 py-1 text-xs text-foreground hover:bg-surface-2"
    >
      {choices.map((choice) => (
        <option key={choice} value={choice}>
          {timeZoneOptionLabel(choice)}
        </option>
      ))}
    </select>
  );
}
