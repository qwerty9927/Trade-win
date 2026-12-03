"use client";

import { useSyncExternalStore } from "react";

import {
  DEFAULT_POSITION_ACCOUNT,
  type PositionAccount,
  parsePositionAccount,
} from "@/features/drawings/utils/positionMath";

const ACCOUNT_KEY = "tradewin:position-account";
const accountListeners = new Set<() => void>();
let cachedRawAccount: string | null = null;
let cachedParsedAccount: PositionAccount = DEFAULT_POSITION_ACCOUNT;

/** Account size, risk and fee rate used to size Long/Short Position drawings, kept in localStorage. */
export function usePositionAccount(): PositionAccount {
  return useSyncExternalStore(
    subscribePositionAccount,
    readPositionAccountSnapshot,
    () => DEFAULT_POSITION_ACCOUNT,
  );
}

export function readPositionAccountSnapshot(): PositionAccount {
  if (typeof window === "undefined") return DEFAULT_POSITION_ACCOUNT;
  try {
    const raw = window.localStorage.getItem(ACCOUNT_KEY);
    if (raw === cachedRawAccount) return cachedParsedAccount;
    cachedRawAccount = raw;
    cachedParsedAccount = raw ? parsePositionAccount(JSON.parse(raw)) : DEFAULT_POSITION_ACCOUNT;
    return cachedParsedAccount;
  } catch {
    cachedParsedAccount = DEFAULT_POSITION_ACCOUNT;
    return DEFAULT_POSITION_ACCOUNT;
  }
}

export function subscribePositionAccount(listener: () => void): () => void {
  accountListeners.add(listener);
  return () => accountListeners.delete(listener);
}

export function writePositionAccount(next: PositionAccount): void {
  try {
    window.localStorage.setItem(ACCOUNT_KEY, JSON.stringify(next));
  } catch {
    // Storage can be full or blocked; the settings then last only for this page view.
  }
  accountListeners.forEach((notify) => notify());
}
