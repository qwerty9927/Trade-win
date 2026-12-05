"use client";

import { useCallback, useEffect, useState } from "react";

import {
  fetchFuturesFills,
  fetchFuturesPosition,
  recordFuturesFill,
  reverseFuturesFill,
  updateFuturesFill,
} from "@/features/pnl/services/futuresJournalApi";
import type {
  FuturesFill,
  FuturesFillChanges,
  FuturesFillInput,
  FuturesPosition,
} from "@/features/pnl/types/futuresJournal";
import { isAbort } from "@/lib/api/browserClient";

export interface FuturesPositionStore {
  readonly position: FuturesPosition | null;
  /** Most recent fills of the symbol, newest first (reversal entries included). */
  readonly fills: readonly FuturesFill[];
  readonly loading: boolean;
  readonly saving: boolean;
  readonly error: string | null;
  /** Records a fill; resolves true once it is stored and the position reloaded. */
  readonly record: (input: Omit<FuturesFillInput, "productId">) => Promise<boolean>;
  readonly reverse: (fill: FuturesFill) => Promise<boolean>;
  /** Edits a fill's take profit / stop loss or chart visibility. */
  readonly update: (tradeId: string, changes: FuturesFillChanges) => Promise<boolean>;
  readonly clearError: () => void;
}

interface Loaded {
  readonly symbol: string;
  readonly position: FuturesPosition | null;
  readonly fills: readonly FuturesFill[];
  readonly loadError: string | null;
}

/** Loads your recorded futures position and fills for `symbol` and keeps them in sync after edits. */
export function useFuturesPosition(symbol: string): FuturesPositionStore {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [saving, setSaving] = useState(false);
  const [mutationError, setMutationError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void loadJournal(symbol, controller.signal).then((next) => {
      if (next !== null && !controller.signal.aborted) setLoaded(next);
    });
    return () => controller.abort();
  }, [symbol]);

  const mutate = useCallback(
    async (request: () => Promise<unknown>, fallbackError: string): Promise<boolean> => {
      setSaving(true);
      setMutationError(null);
      try {
        await request();
        const next = await loadJournal(symbol);
        if (next !== null) setLoaded(next);
        return true;
      } catch (cause: unknown) {
        setMutationError(cause instanceof Error ? cause.message : fallbackError);
        return false;
      } finally {
        setSaving(false);
      }
    },
    [symbol],
  );

  const record = useCallback(
    (input: Omit<FuturesFillInput, "productId">) =>
      mutate(() => recordFuturesFill({ ...input, productId: symbol }), "Failed to record the fill"),
    [mutate, symbol],
  );

  const reverse = useCallback(
    (fill: FuturesFill) => mutate(() => reverseFuturesFill(fill, new Date()), "Failed to remove the fill"),
    [mutate],
  );

  const update = useCallback(
    (tradeId: string, changes: FuturesFillChanges) =>
      mutate(() => updateFuturesFill(tradeId, changes), "Failed to update the fill"),
    [mutate],
  );

  const clearError = useCallback(() => setMutationError(null), []);
  const current = loaded !== null && loaded.symbol === symbol ? loaded : null;

  return {
    position: current?.position ?? null,
    fills: current?.fills ?? [],
    loading: current === null,
    saving,
    error: mutationError ?? current?.loadError ?? null,
    record,
    reverse,
    update,
    clearError,
  };
}

/** Position and fills of `symbol`; a failed load becomes `loadError`, an abort becomes null. */
async function loadJournal(symbol: string, signal?: AbortSignal): Promise<Loaded | null> {
  try {
    const [position, fills] = await Promise.all([
      fetchFuturesPosition(symbol, signal),
      fetchFuturesFills(symbol, signal),
    ]);
    return { symbol, position, fills, loadError: null };
  } catch (cause: unknown) {
    if (isAbort(cause)) return null;
    const message = cause instanceof Error ? cause.message : "Failed to load your futures position";
    return { symbol, position: null, fills: [], loadError: message };
  }
}
