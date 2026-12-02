"use client";

import { useSyncExternalStore } from "react";

import { type AnyRailToolId, allGroup1Tools } from "@/features/drawings/utils/toolCatalog";

const FAVORITES_KEY = "tradewin:drawing-favorites";
const VALID_TOOL_IDS = new Set<string>(allGroup1Tools().map((t) => t.id));
const EMPTY_FAVORITES: readonly AnyRailToolId[] = [];
const favoriteListeners = new Set<() => void>();
let cachedRawFavorites: string | null = null;
let cachedParsedFavorites: readonly AnyRailToolId[] = EMPTY_FAVORITES;

/** Favorite rail tools, persisted in localStorage and shared by every subscriber. */
export function useDrawingFavorites(): readonly AnyRailToolId[] {
  return useSyncExternalStore(subscribeFavorites, readFavoritesSnapshot, () => EMPTY_FAVORITES);
}

export function readFavoritesSnapshot(): readonly AnyRailToolId[] {
  if (typeof window === "undefined") return EMPTY_FAVORITES;
  try {
    const raw = window.localStorage.getItem(FAVORITES_KEY);
    if (raw === cachedRawFavorites) return cachedParsedFavorites;
    cachedRawFavorites = raw;
    if (!raw) {
      cachedParsedFavorites = EMPTY_FAVORITES;
      return EMPTY_FAVORITES;
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      cachedParsedFavorites = EMPTY_FAVORITES;
      return EMPTY_FAVORITES;
    }
    cachedParsedFavorites = parsed.filter(
      (item): item is AnyRailToolId => typeof item === "string" && VALID_TOOL_IDS.has(item),
    );
    return cachedParsedFavorites;
  } catch {
    return EMPTY_FAVORITES;
  }
}

export function subscribeFavorites(listener: () => void): () => void {
  favoriteListeners.add(listener);
  return () => favoriteListeners.delete(listener);
}

export function writeFavorites(next: readonly AnyRailToolId[]): void {
  try {
    window.localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  favoriteListeners.forEach((fn) => fn());
}
