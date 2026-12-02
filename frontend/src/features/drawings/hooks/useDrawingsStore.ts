"use client";

import { useCallback, useEffect, useState } from "react";

import {
  createDrawing,
  deleteDrawing,
  fetchDrawings,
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

  const update = useCallback(
    async (drawingId: string, payload: UpdateDrawingPayload): Promise<ChartDrawing | null> => {
      setSaving(true);
      setMutationError(null);
      let snapshot: LoadedDrawings | null = null;
      setLoaded((prev) => {
        snapshot = prev;
        if (!prev || prev.symbol !== symbol) return prev;
        return {
          ...prev,
          items: prev.items.map((d) => {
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
        };
      });
      try {
        const updated = await updateDrawing(drawingId, payload);
        setLoaded((prev) =>
          prev && prev.symbol === symbol
            ? { ...prev, items: prev.items.map((d) => (d.id === drawingId ? updated : d)) }
            : prev,
        );
        return updated;
      } catch (cause: unknown) {
        if (snapshot) setLoaded(snapshot);
        setMutationError(cause instanceof Error ? cause.message : "Failed to update drawing");
        return null;
      } finally {
        setSaving(false);
      }
    },
    [symbol],
  );

  const remove = useCallback(
    async (drawingId: string): Promise<void> => {
      setSaving(true);
      setMutationError(null);
      let snapshot: LoadedDrawings | null = null;
      setLoaded((prev) => {
        snapshot = prev;
        if (!prev || prev.symbol !== symbol) return prev;
        return { ...prev, items: prev.items.filter((d) => d.id !== drawingId) };
      });
      try {
        await deleteDrawing(drawingId);
      } catch (cause: unknown) {
        if (snapshot) setLoaded(snapshot);
        setMutationError(cause instanceof Error ? cause.message : "Failed to delete drawing");
      } finally {
        setSaving(false);
      }
    },
    [symbol],
  );

  const clearError = useCallback(() => setMutationError(null), []);

  return { drawings, loading, saving, error, create, update, remove, clearError };
}
