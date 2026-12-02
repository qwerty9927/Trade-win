"use client";

import { useEffect, useState } from "react";

/** Seconds before a provider/backend failure is retried automatically. */
const AUTO_RETRY_SECONDS = 10;
const RETRYABLE = new Set([0, 502, 503, 504]);
const SKELETON_HEIGHTS = [38, 52, 47, 63, 58, 71, 66, 59, 74, 69, 62, 55, 61, 48, 57, 64, 70, 66, 53, 45];

/** Figma "04 Loading": legend placeholders plus muted candle silhouettes. */
export function ChartSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading chart" className="absolute inset-0 p-3">
      <div className="h-3 w-48 animate-pulse rounded bg-surface-2" />
      <div className="mt-2 h-2.5 w-72 animate-pulse rounded bg-surface-2" />
      <div className="absolute inset-x-6 bottom-8 flex h-2/3 items-end gap-1.5">
        {SKELETON_HEIGHTS.map((height, index) => (
          <span
            key={index}
            className="flex-1 animate-pulse rounded-sm bg-surface-2"
            style={{ height: `${height}%` }}
          />
        ))}
      </div>
    </div>
  );
}

type ErrorProps = {
  readonly symbol: string;
  readonly message: string;
  readonly httpStatus: number;
  readonly onRetry: () => void;
  readonly onChoosePair: () => void;
};

function useCountdown(isActive: boolean, onDone: () => void): number {
  const [remaining, setRemaining] = useState(AUTO_RETRY_SECONDS);
  useEffect(() => {
    if (!isActive) return;
    const id = setInterval(() => setRemaining((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(id);
  }, [isActive]);
  useEffect(() => {
    if (isActive && remaining === 0) onDone();
  }, [isActive, remaining, onDone]);
  return remaining;
}

/** Figma "05 Provider unavailable" (also used for unknown pairs, without auto-retry). */
export function ChartError({ symbol, message, httpStatus, onRetry, onChoosePair }: ErrorProps) {
  const isRetryable = RETRYABLE.has(httpStatus);
  const remaining = useCountdown(isRetryable, onRetry);
  const isNotFound = httpStatus === 404;
  const isBackendDown = httpStatus === 0 || httpStatus === 503;
  const title = isNotFound
    ? "Market not found"
    : isBackendDown
      ? "Trade-win backend unreachable"
      : "Market data provider unavailable";
  const body = isNotFound
    ? `${symbol} isn't an online Coinbase pair.`
    : isBackendDown
      ? `The chart service isn't responding. Candles for ${symbol} will load as soon as it's back.`
      : `Coinbase didn't answer in time. Candles for ${symbol} will load as soon as it's back.`;
  const caption = isRetryable
    ? `Error ${httpStatus || "network"} · retrying automatically in ${remaining}s`
    : message;

  return (
    <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-6 text-center">
      <span
        aria-hidden
        className="flex size-10 items-center justify-center rounded-full bg-down-soft text-down-text"
      >
        !
      </span>
      <p className="text-sm font-semibold">{title}</p>
      <p className="max-w-xs text-xs text-subtle">{body}</p>
      <div className="mt-2 flex gap-2">
        {!isNotFound && (
          <button
            type="button"
            onClick={onRetry}
            className="rounded bg-accent px-3 py-1 text-xs font-semibold text-accent-fg"
          >
            Try again
          </button>
        )}
        <button type="button" onClick={onChoosePair} className="rounded px-3 py-1 text-xs hover:bg-surface-2">
          Choose another pair
        </button>
      </div>
      <p className="text-[11px] text-muted">{caption}</p>
    </div>
  );
}
