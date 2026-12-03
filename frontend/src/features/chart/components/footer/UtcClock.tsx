"use client";

import { useNow } from "@/hooks/useNow";
import { formatUtcClock } from "@/lib/utils/format";

/** Status-bar UTC clock. Owns the 1s timer so only this span re-renders every second. */
export function UtcClock() {
  const now = useNow();
  return <span>{now ? formatUtcClock(now) : ""}</span>;
}
