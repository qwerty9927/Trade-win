"use client";

import { useCallback, useEffect, useState } from "react";

import {
  clearDrawings,
  createDrawing,
  deleteDrawing,
  fetchDrawings,
  setDrawingsVisibility,
  updateDrawing,
} from "@/features/drawings/services/drawingsApi";
import type {
  ChartDrawing,
  CreateDrawingPayload,
  UpdateDrawingPayload,
} from "@/features/drawings/types/drawing";
import { isAbort } from "@/lib/api/browserClient";

export interface DrawingsStore {
  readonly drawings: readonly ChartDrawing[];
  readonly loading: boolean;
  readonly saving: boolean;
  readonly error: string | null;
  readonly create: (payload: CreateDrawingPayload) => Promise<ChartDrawing | null>;
  readonly update: (drawingId: string, payload: UpdateDrawingPayload) => Promise<ChartDrawing | null>;
  readonly remove: (drawingId: string) => Promise<void>;
  readonly setAllVisible: (visible: boolean) => Promise<boolean>;
  readonly clearAll: () => Promise<boolean>;
  readonly clearError: () => void;
}

interface LoadedDrawings {
  readonly symbol: string;
  readonly items: readonly ChartDrawing[];
  readonly loadError: string | null;
}

/** Loads persisted symbol-wide drawings and keeps mutations synced with FastAPI via `/api/drawings`. */
export function useDrawingsStore(symbol: string): DrawingsStore {
  const [loaded, setLoaded] = useState<LoadedDrawings | null>(null);
  const [saving, setSaving] = useState(false);
  const [mutationError, setMutationError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchDrawings(symbol, null, controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) {
          setLoaded({ symbol, items, loadError: null });
        }
      })
      .catch((cause: unknown) => {
        if (!isAbort(cause)) {
          setLoaded({
            symbol,
            items: [],
            loadError: cause instanceof Error ? cause.message : "Failed to load drawings",
          });
        }
      });
    return () => controller.abort();
  }, [symbol]);

  const loading = loaded === null || loaded.symbol !== symbol;
  const drawings = loaded !== null && loaded.symbol === symbol ? loaded.items : [];
  const error = mutationError ?? (loaded?.symbol === symbol ? loaded.loadError : null);

  const create = useCallback(
    async (payload: CreateDrawingPayload): Promise<ChartDrawing | null> => {
      setSaving(true);
      setMutationError(null);
      try {
        const created = await createDrawing(payload);
        setLoaded((prev) =>
          prev && prev.symbol === symbol
            ? { ...prev, items: [created, ...prev.items] }
            : { symbol, items: [created], loadError: null },
        );
        return created;
      } catch (cause: unknown) {
        setMutationError(cause instanceof Error ? cause.message : "Failed to save drawing");
        return null;
      } finally {
        setSaving(false);
      }
    },
    [symbol],
  );

  const runOptimistic = useCallback(
    async <T,>(
      optimisticTransform: (items: readonly ChartDrawing[]) => readonly ChartDrawing[],
      request: () => Promise<T>,
      fallbackError: string,
      reconcile?: (items: readonly ChartDrawing[], result: T) => readonly ChartDrawing[],
    ): Promise<{ ok: true; value: T } | { ok: false }> => {
      setSaving(true);
      setMutationError(null);
      let snapshot: LoadedDrawings | null = null;
      setLoaded((prev) => {
        snapshot = prev;
        if (!prev || prev.symbol !== symbol) return prev;
        return { ...prev, items: optimisticTransform(prev.items) };
      });
      try {
        const value = await request();
        if (reconcile) {
          setLoaded((prev) =>
            prev && prev.symbol === symbol
              ? { ...prev, items: reconcile(prev.items, value) }
              : prev,
          );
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
    [symbol],
  );

  const update = useCallback(
    async (drawingId: string, payload: UpdateDrawingPayload): Promise<ChartDrawing | null> => {
      const outcome = await runOptimistic(
        (items) =>
          items.map((d) => {
            if (d.id !== drawingId) return d;
            const nextLabel = payload.clear_label
              ? null
              : payload.label !== undefined
                ? payload.label
                : d.label;
            return {
              ...d,
              anchors: payload.anchors ?? d.anchors,
              style: payload.style ?? d.style,
              label: nextLabel,
              locked: payload.locked ?? d.locked,
              visible: payload.visible ?? d.visible,
            };
          }),
        () => updateDrawing(drawingId, payload),
        "Failed to update drawing",
        (items, updated) => items.map((d) => (d.id === drawingId ? updated : d)),
      );
      return outcome.ok ? outcome.value : null;
    },
    [runOptimistic],
  );

  const remove = useCallback(
    async (drawingId: string): Promise<void> => {
      await runOptimistic(
        (items) => items.filter((d) => d.id !== drawingId),
        () => deleteDrawing(drawingId),
        "Failed to delete drawing",
      );
    },
    [runOptimistic],
  );

  const setAllVisible = useCallback(
    async (visible: boolean): Promise<boolean> => {
      const outcome = await runOptimistic(
        (items) => items.map((d) => (d.visible === visible ? d : { ...d, visible })),
        () => setVisibilityAndReload(symbol, visible),
        "Failed to update drawings visibility",
        (items, fresh) => fresh ?? items,
      );
      return outcome.ok;
    },
    [runOptimistic, symbol],
  );

  const clearAll = useCallback(async (): Promise<boolean> => {
    const outcome = await runOptimistic(
      () => [],
      () => clearDrawings(symbol),
      "Failed to remove all drawings",
    );
    return outcome.ok;
  }, [runOptimistic, symbol]);

  const clearError = useCallback(() => setMutationError(null), []);

  return {
    drawings,
    loading,
    saving,
    error,
    create,
    update,
    remove,
    setAllVisible,
    clearAll,
    clearError,
  };
}

/**
 * Applies the bulk visibility change, then reloads the list so `updated_at` and any
 * drawings changed elsewhere match the server. The change itself has already been
 * saved, so a failed reload keeps the optimistic list (`null`) instead of rolling back.
 */
async function setVisibilityAndReload(
  symbol: string,
  visible: boolean,
): Promise<readonly ChartDrawing[] | null> {
  await setDrawingsVisibility(symbol, visible);
  try {
    return await fetchDrawings(symbol);
  } catch {
    return null;
  }
}
