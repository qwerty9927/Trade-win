"use client";

import { useEffect, useState } from "react";

/** The current time, ticking every second; null until mounted so SSR and hydration match. */
export function useNow(): Date | null {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}
