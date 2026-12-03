"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import {
  createWatchlist,
  deleteWatchlist,
  fetchAllWatchlists,
  updateWatchlist,
} from "@/features/markets/services/watchlistsApi";
import {
  addSymbolToList,
  pickActiveWatchlist,
  removeSymbolFromList,
  validateWatchlistName,
} from "@/features/markets/utils/watchlist";
import { isAbort } from "@/lib/api/browserClient";
import type { Watchlist } from "@/types/market";

export interface WatchlistsStore {
  readonly watchlists: readonly Watchlist[];
  readonly activeWatchlist: Watchlist | null;
  readonly loading: boolean;
  readonly saving: boolean;
  readonly error: string | null;
  readonly selectWatchlist: (watchlistId: string) => void;
  readonly create: (name: string, symbols?: readonly string[]) => Promise<Watchlist | null>;
  readonly rename: (watchlistId: string, name: string) => Promise<Watchlist | null>;
  readonly addSymbol: (watchlistId: string, symbol: string) => Promise<Watchlist | null>;
  readonly removeSymbol: (watchlistId: string, symbol: string) => Promise<Watchlist | null>;
  readonly remove: (watchlistId: string) => Promise<boolean>;
  readonly clearError: () => void;
}

interface LoadedWatchlists {
  readonly items: readonly Watchlist[];
  readonly loadError: string | null;
}

/** Loads persisted watchlists and keeps mutations synced with FastAPI via `/api/watchlists`. */
export function useWatchlistsStore(): WatchlistsStore {
  const [loaded, setLoaded] = useState<LoadedWatchlists | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [mutationError, setMutationError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchAllWatchlists(controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) {
          setLoaded({ items, loadError: null });
        }
      })
      .catch((cause: unknown) => {
        if (!isAbort(cause)) {
          setLoaded({
            items: [],
            loadError: cause instanceof Error ? cause.message : "Watchlists unavailable",
          });
        }
      });
    return () => controller.abort();
  }, []);

  const loading = loaded === null;
  const watchlists = useMemo(() => loaded?.items ?? [], [loaded]);
  const activeWatchlist = pickActiveWatchlist(watchlists, selectedId);
  const error = mutationError ?? loaded?.loadError ?? null;

  const runOptimistic = useCallback(
    async <T,>(
      optimisticTransform: (items: readonly Watchlist[]) => readonly Watchlist[],
      request: () => Promise<T>,
      fallbackError: string,
      reconcile?: (items: readonly Watchlist[], result: T) => readonly Watchlist[],
    ): Promise<{ ok: true; value: T } | { ok: false }> => {
      setSaving(true);
      setMutationError(null);
      let snapshot: LoadedWatchlists | null = null;
      setLoaded((prev) => {
        snapshot = prev;
        if (!prev) return prev;
        return { ...prev, items: optimisticTransform(prev.items) };
      });
      try {
        const value = await request();
        if (reconcile) {
          setLoaded((prev) => (prev ? { ...prev, items: reconcile(prev.items, value) } : prev));
        }
        return { ok: true, value };
      } catch (cause: unknown) {
        if (snapshot) setLoaded(snapshot);
        setMutationError(cause instanceof Error ? cause.message : fallbackError);
        return { ok: false };
      } finally {
        setSaving(false);
      }
    },
    [],
  );

  const create = useCallback(
    async (rawName: string, symbols: readonly string[] = []): Promise<Watchlist | null> => {
      const check = validateWatchlistName(rawName);
      if (!check.ok) {
        setMutationError(check.error);
        return null;
      }
      setSaving(true);
      setMutationError(null);
      try {
        const created = await createWatchlist({ name: check.value, symbols });
        setLoaded((prev) =>
          prev ? { ...prev, items: [created, ...prev.items] } : { items: [created], loadError: null },
        );
        setSelectedId(created.id);
        return created;
      } catch (cause: unknown) {
        setMutationError(cause instanceof Error ? cause.message : "Failed to create watchlist");
        return null;
      } finally {
        setSaving(false);
      }
    },
    [],
  );

  const rename = useCallback(
    async (watchlistId: string, rawName: string): Promise<Watchlist | null> => {
      const check = validateWatchlistName(rawName);
      if (!check.ok) {
        setMutationError(check.error);
        return null;
      }
      const outcome = await runOptimistic(
        (items) => items.map((w) => (w.id === watchlistId ? { ...w, name: check.value } : w)),
        () => updateWatchlist(watchlistId, { name: check.value }),
        "Failed to rename watchlist",
        (items, updated) => items.map((w) => (w.id === watchlistId ? updated : w)),
      );
      return outcome.ok ? outcome.value : null;
    },
    [runOptimistic],
  );

  const patchSymbols = useCallback(
    async (
      watchlistId: string,
      transform: (symbols: readonly string[]) => readonly string[],
      fallbackError: string,
    ): Promise<Watchlist | null> => {
      const current = watchlists.find((w) => w.id === watchlistId);
      if (!current) return null;
      const nextSymbols = transform(current.symbols);
      if (nextSymbols === current.symbols) return current;
      const outcome = await runOptimistic(
        (items) => items.map((w) => (w.id === watchlistId ? { ...w, symbols: nextSymbols } : w)),
        () => updateWatchlist(watchlistId, { symbols: nextSymbols }),
        fallbackError,
        (items, updated) => items.map((w) => (w.id === watchlistId ? updated : w)),
      );
      return outcome.ok ? outcome.value : null;
    },
    [runOptimistic, watchlists],
  );

  const addSymbol = useCallback(
    (watchlistId: string, symbol: string) =>
      patchSymbols(
        watchlistId,
        (symbols) => addSymbolToList(symbols, symbol),
        "Failed to add symbol to watchlist",
      ),
    [patchSymbols],
  );

  const removeSymbol = useCallback(
    (watchlistId: string, symbol: string) =>
      patchSymbols(
        watchlistId,
        (symbols) => removeSymbolFromList(symbols, symbol),
        "Failed to remove symbol from watchlist",
      ),
    [patchSymbols],
  );

  const remove = useCallback(
    async (watchlistId: string): Promise<boolean> => {
      const outcome = await runOptimistic(
        (items) => items.filter((w) => w.id !== watchlistId),
        () => deleteWatchlist(watchlistId),
        "Failed to delete watchlist",
      );
      if (outcome.ok && selectedId === watchlistId) {
        setSelectedId(null);
      }
      return outcome.ok;
    },
    [runOptimistic, selectedId],
  );

  const clearError = useCallback(() => setMutationError(null), []);

  return {
    watchlists,
    activeWatchlist,
    loading,
    saving,
    error,
    selectWatchlist: setSelectedId,
    create,
    rename,
    addSymbol,
    removeSymbol,
    remove,
    clearError,
  };
}
