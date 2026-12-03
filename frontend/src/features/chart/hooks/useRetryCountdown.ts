"use client";

import { useEffect, useState } from "react";

import { secondsUntil } from "@/features/chart/utils/liveFeed";

const TICK_MS = 1000;

/**
 * Seconds left until `retryAt` (epoch ms), ticking once a second only while a retry is
 * scheduled, so a healthy feed never re-renders the workspace on a timer. `null` when no
 * retry is scheduled or before the first tick.
 */
export function useRetryCountdown(retryAt: number | null): number | null {
  const [tick, setTick] = useState<{ readonly retryAt: number; readonly now: number } | null>(
    null,
  );

  useEffect(() => {
    if (retryAt === null) return;
    const id = setInterval(() => setTick({ retryAt, now: Date.now() }), TICK_MS);
    return () => clearInterval(id);
  }, [retryAt]);

  if (retryAt === null || tick?.retryAt !== retryAt) return null;
  return secondsUntil(retryAt, tick.now);
}
