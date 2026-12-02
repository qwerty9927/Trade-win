import { useCallback, useEffect, useRef, useState } from "react";

import { getLiveBaseUrl } from "@/config/env";
import {
  type LiveState,
  type LiveTicker,
  type LiveTrade,
  liveSocketUrl,
  parseLiveMessage,
  reconnectDelay,
} from "@/features/chart/utils/liveFeed";

/** Close codes the backend uses for requests that retrying cannot fix. */
const FATAL_CLOSE_CODES = new Set([1008, 4404]);

export type LiveStatus = LiveState | "offline";

export interface LiveFeed {
  readonly status: LiveStatus;
  /** Epoch ms of the next reconnect attempt while reconnecting, else null. */
  readonly retryAt: number | null;
  readonly ticker: LiveTicker | null;
  readonly retryNow: () => void;
}

interface Handlers {
  readonly onTrade: (trade: LiveTrade) => void;
  /** Called when events may have been missed (reconnect, lag): reload history. */
  readonly onResync: () => void;
}

/**
 * Streams one market from the backend WebSocket, reconnecting with backoff. Upstream status
 * ("reconnecting" from Coinbase) and our own socket drops both surface as `reconnecting`.
 */
export function useLiveFeed(symbol: string, handlers: Handlers): LiveFeed {
  const [tagged, setTagged] = useState<{ symbol: string; status: LiveStatus } | null>(null);
  const [retryAt, setRetryAt] = useState<number | null>(null);
  const [ticker, setTicker] = useState<LiveTicker | null>(null);
  const handlersRef = useRef(handlers);
  const retryNowRef = useRef<() => void>(() => {});

  useEffect(() => {
    handlersRef.current = handlers;
  }, [handlers]);

  useEffect(() => {
    let socket: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;
    let disposed = false;
    let needsResync = false;

    const setStatus = (status: LiveStatus) => setTagged({ symbol, status });

    const onStatus = (state: LiveState) => {
      setStatus(state);
      setRetryAt(null);
      if (state === "reconnecting") needsResync = true;
      if (state !== "live") return;
      attempt = 0;
      if (needsResync) handlersRef.current.onResync();
      needsResync = false;
    };

    const onMessage = (event: MessageEvent) => {
      if (disposed) return;
      const message = parseLiveMessage(event.data);
      if (!message) return;
      if (message.type === "status") onStatus(message.state);
      else if (message.type === "lagged") handlersRef.current.onResync();
      else if (message.type === "trade" && message.trade.productId === symbol) {
        handlersRef.current.onTrade(message.trade);
      } else if (message.type === "ticker" && message.ticker.productId === symbol) {
        setTicker(message.ticker);
      }
    };

    const connect = () => {
      clearTimeout(timer);
      socket = new WebSocket(liveSocketUrl(getLiveBaseUrl(), symbol));
      socket.onmessage = onMessage;
      socket.onclose = (event) => {
        if (disposed) return;
        if (FATAL_CLOSE_CODES.has(event.code)) {
          setStatus("offline");
          setRetryAt(null);
          return;
        }
        needsResync = true;
        const delay = reconnectDelay(attempt);
        attempt += 1;
        setStatus("reconnecting");
        setRetryAt(Date.now() + delay);
        timer = setTimeout(connect, delay);
      };
    };

    retryNowRef.current = () => {
      if (socket?.readyState === WebSocket.OPEN) return;
      if (socket) {
        socket.onmessage = null;
        socket.onclose = null;
      }
      socket?.close();
      connect();
    };
    connect();
    return () => {
      disposed = true;
      clearTimeout(timer);
      if (socket) {
        socket.onmessage = null;
        socket.onclose = null;
        socket.close();
      }
    };
  }, [symbol]);

  const retryNow = useCallback(() => retryNowRef.current(), []);
  const status = tagged?.symbol === symbol ? tagged.status : "connecting";
  return { status, retryAt, ticker: ticker?.productId === symbol ? ticker : null, retryNow };
}
