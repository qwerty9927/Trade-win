"use client";

import { useSyncExternalStore } from "react";

import {
  DEFAULT_TIME_ZONE,
  parseTimeZoneChoice,
  type TimeZoneChoice,
} from "@/features/chart/utils/timeZone";

const TIME_ZONE_KEY = "tradewin:chart-time-zone";
const listeners = new Set<() => void>();

/** The chart's time zone choice, persisted in localStorage; UTC until mounted and by default. */
export function useChartTimeZone(): TimeZoneChoice {
  return useSyncExternalStore(subscribeTimeZone, readTimeZone, () => DEFAULT_TIME_ZONE);
}

export function writeChartTimeZone(next: TimeZoneChoice): void {
  try {
    window.localStorage.setItem(TIME_ZONE_KEY, next);
  } catch {
    // Storage may be full or blocked; the choice then lasts until reload only.
  }
  listeners.forEach((fn) => fn());
}

function readTimeZone(): TimeZoneChoice {
  try {
    return parseTimeZoneChoice(window.localStorage.getItem(TIME_ZONE_KEY)) ?? DEFAULT_TIME_ZONE;
  } catch {
    return DEFAULT_TIME_ZONE;
  }
}

function subscribeTimeZone(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
