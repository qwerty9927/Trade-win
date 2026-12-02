"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { ChartError, ChartSkeleton } from "@/components/chart/ChartStates";
import { IntervalSelector } from "@/components/chart/IntervalSelector";
import { Legend } from "@/components/chart/Legend";
import { LiveStatus } from "@/components/chart/LiveStatus";
import { PriceChart } from "@/components/chart/PriceChart";
import { QuoteCard } from "@/components/chart/QuoteCard";
import { ReconnectBanner } from "@/components/chart/ReconnectBanner";
import { SymbolPicker } from "@/components/chart/SymbolPicker";
import { WatchlistPanel } from "@/components/chart/WatchlistPanel";
import { DrawingRail } from "@/components/chart/drawing-rail/DrawingRail";
import { FavoritesFloatingBar } from "@/components/chart/drawing-rail/FavoritesFloatingBar";
import { DrawingInspectorBar } from "@/components/chart/drawings/DrawingInspectorBar";
import { useDrawingsStore } from "@/components/chart/drawings/useDrawingsStore";
import { useLiveFeed } from "@/components/chart/useLiveFeed";
import { useMarketData } from "@/components/chart/useMarketData";
import { CoinIcon } from "@/components/ui/CoinIcon";
import type { Market } from "@/lib/api/types";
import { type AnyRailToolId, allGroup1Tools } from "@/lib/drawings/catalog";
import { type ChartBar, lastBar } from "@/lib/market/candles";
import { formatPrice, formatUtcClock } from "@/lib/market/format";
import { type Interval, intervalSeconds } from "@/lib/market/intervals";
import { type LiveTrade, applyTrade, tickerToStats } from "@/lib/market/live";
import { chartHref } from "@/lib/market/params";

type Props = {
  readonly markets: readonly Market[];
  readonly marketsError: string | null;
  readonly initialSymbol: string;
  readonly initialInterval: Interval;
};

/** Live bars are tagged with the history array they extend, so a reload discards them. */
type LiveBars = {
  readonly source: readonly ChartBar[];
  readonly bars: readonly ChartBar[];
  readonly lastTradeId: number;
};

const FAVORITES_KEY = "tradewin:drawing-favorites";
const VALID_TOOL_IDS = new Set<string>(allGroup1Tools().map((t) => t.id));
const EMPTY_FAVORITES: readonly AnyRailToolId[] = [];
const favoriteListeners = new Set<() => void>();
let cachedRawFavorites: string | null = null;
let cachedParsedFavorites: readonly AnyRailToolId[] = EMPTY_FAVORITES;

function readFavoritesSnapshot(): readonly AnyRailToolId[] {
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

function subscribeFavorites(listener: () => void): () => void {
  favoriteListeners.add(listener);
  return () => favoriteListeners.delete(listener);
}

function writeFavorites(next: readonly AnyRailToolId[]): void {
  try {
    window.localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  favoriteListeners.forEach((fn) => fn());
}

function useNow(): Date | null {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/** Folds live trades into the loaded history for the current interval. */
function useLiveBars(history: readonly ChartBar[] | null, interval: Interval) {
  const [live, setLive] = useState<LiveBars | null>(null);
  const historyRef = useRef(history);
  const intervalRef = useRef(interval);

  useEffect(() => {
    historyRef.current = history;
    intervalRef.current = interval;
  }, [history, interval]);

  const onTrade = useCallback((trade: LiveTrade) => {
    const source = historyRef.current;
    if (!source) return;
    const secs = intervalSeconds(intervalRef.current);
    setLive((prev) => {
      const current = prev?.source === source ? prev : null;
      if (current && trade.tradeId <= current.lastTradeId) return prev; // duplicate or replay
      return {
        source,
        bars: applyTrade(current ? current.bars : source, trade, secs),
        lastTradeId: trade.tradeId,
      };
    });
  }, []);

  const bars = history !== null && live?.source === history ? live.bars : history;
  return { bars, onTrade };
}

/** The /chart workspace: toolbar, Group 1 drawing rail, live chart with legend, status bar and right-hand sidebar. */
export function ChartView({ markets, marketsError, initialSymbol, initialInterval }: Props) {
  const [symbol, setSymbol] = useState(initialSymbol);
  const [interval, setChartInterval] = useState(initialInterval);
  const [isPickerOpen, setPickerOpen] = useState(false);
  const [hovered, setHovered] = useState<ChartBar | null>(null);

  const [activeToolId, setActiveToolId] = useState<AnyRailToolId>("cursor_cross");
  const [lastCursorToolId, setLastCursorToolId] = useState<AnyRailToolId>("cursor_cross");
  const [showFavoritesBar, setShowFavoritesBar] = useState(true);
  const [valuesTooltipOnLongPress, setValuesTooltipOnLongPress] = useState(true);
  const [selectedDrawingId, setSelectedDrawingId] = useState<string | null>(null);
  const [isEditingLabel, setIsEditingLabel] = useState(false);
  const cancelDraftRef = useRef<() => void>(() => {});

  const favorites = useSyncExternalStore(
    subscribeFavorites,
    readFavoritesSnapshot,
    () => EMPTY_FAVORITES,
  );

  const { data, retry } = useMarketData(symbol, interval);
  const { bars, onTrade } = useLiveBars(data.status === "ready" ? data.bars : null, interval);
  const handlers = useMemo(() => ({ onTrade, onResync: retry }), [onTrade, retry]);
  const feed = useLiveFeed(symbol, handlers);
  const drawingsStore = useDrawingsStore(symbol);
  const now = useNow();

  const market = markets.find((m) => m.id === symbol);
  const increment = market?.price_increment ?? "0.01";
  const latest = bars ? lastBar(bars) : null;
  const restStats = data.status === "ready" ? data.stats : null;
  const stats = feed.ticker ? tickerToStats(feed.ticker) : restStats;
  const retryIn =
    feed.retryAt !== null && now
      ? Math.max(0, Math.ceil((feed.retryAt - now.getTime()) / 1000))
      : null;
  const lastCandleAt = latest
    ? `${formatUtcClock(new Date(latest.time * 1000)).slice(0, 5)} UTC`
    : null;

  const selectedDrawing =
    drawingsStore.drawings.find((d) => d.id === selectedDrawingId) ?? null;

  useEffect(() => {
    window.history.replaceState(null, "", chartHref({ symbol, interval }));
  }, [symbol, interval]);

  useEffect(() => {
    const price = latest ? ` ${formatPrice(latest.close, increment)}` : "";
    document.title = `${symbol}${price} · Trade-win`;
  }, [symbol, latest, increment]);

  const selectSymbol = useCallback((next: string) => {
    setSymbol(next);
    setHovered(null);
    setSelectedDrawingId(null);
    setIsEditingLabel(false);
    setPickerOpen(false);
  }, []);

  const selectInterval = useCallback((next: Interval) => {
    setChartInterval(next);
    setHovered(null);
  }, []);

  const handleSelectTool = useCallback((toolId: AnyRailToolId) => {
    setActiveToolId(toolId);
    if (toolId.startsWith("cursor_") && toolId !== "cursor_eraser") {
      setLastCursorToolId(toolId);
    }
  }, []);

  const handleToolComplete = useCallback(() => {
    setActiveToolId(lastCursorToolId);
  }, [lastCursorToolId]);

  const handleToggleFavorite = useCallback(
    (toolId: AnyRailToolId) => {
      const exists = favorites.includes(toolId);
      const next = exists ? favorites.filter((id) => id !== toolId) : [...favorites, toolId];
      writeFavorites(next);
      if (!exists) setShowFavoritesBar(true);
    },
    [favorites],
  );

  const handleRegisterCancelDraft = useCallback((fn: () => void) => {
    cancelDraftRef.current = fn;
  }, []);

  const handleRequestAnnotationEdit = useCallback((drawingId: string) => {
    setSelectedDrawingId(drawingId);
    setIsEditingLabel(true);
  }, []);

  return (
    <div className="flex h-dvh flex-col bg-background text-foreground">
      <header className="flex h-10 shrink-0 items-center gap-2 border-b border-line bg-background px-2">
        <button
          type="button"
          onClick={() => setPickerOpen(true)}
          aria-haspopup="dialog"
          className="flex items-center gap-1.5 rounded px-2 py-1 text-xs hover:bg-surface-2"
        >
          <CoinIcon code={symbol.split("-")[0]} />
          <span className="font-semibold">{symbol}</span>
          <span className="text-muted">Coinbase</span>
          <span aria-hidden className="ml-1 rounded border border-line px-1 text-[10px] text-muted">
            /
          </span>
        </button>
        <span aria-hidden className="h-5 w-px bg-line" />
        <IntervalSelector value={interval} onChange={selectInterval} />
        <span className="ml-auto" />
        <LiveStatus status={feed.status} retryIn={retryIn} />
        <button
          type="button"
          onClick={retry}
          aria-label="Reload history"
          className="rounded px-2 py-1 text-xs text-muted hover:bg-surface-2 hover:text-foreground"
        >
          ⟳
        </button>
      </header>

      <div className="flex min-h-0 flex-1">
        <DrawingRail
          activeToolId={activeToolId}
          favorites={favorites}
          showFavoritesBar={showFavoritesBar}
          valuesTooltipOnLongPress={valuesTooltipOnLongPress}
          onSelectTool={handleSelectTool}
          onToggleFavorite={handleToggleFavorite}
          onToggleShowFavoritesBar={() => setShowFavoritesBar((v) => !v)}
          onToggleLongPressTooltip={() => setValuesTooltipOnLongPress((v) => !v)}
          onCancelActiveDraft={() => {
            cancelDraftRef.current();
            setActiveToolId(lastCursorToolId);
          }}
        />

        <main className="flex min-w-0 flex-1 flex-col">
          <div className="relative min-h-0 flex-1 bg-background">
            {data.status === "loading" && <ChartSkeleton />}
            {bars !== null && bars.length === 0 && (
              <p className="absolute inset-0 flex items-center justify-center text-xs text-muted">
                No trades for {symbol} in this period.
              </p>
            )}
            {data.status === "error" && (
              <ChartError
                symbol={symbol}
                message={data.message}
                httpStatus={data.httpStatus}
                onRetry={retry}
                onChoosePair={() => setPickerOpen(true)}
              />
            )}
            {bars !== null && bars.length > 0 && (
              <>
                <Legend
                  title={market?.description ?? symbol}
                  interval={interval}
                  bar={hovered ?? latest}
                  priceIncrement={increment}
                />
                <PriceChart
                  symbol={symbol}
                  bars={bars}
                  priceIncrement={increment}
                  onHover={setHovered}
                  activeToolId={activeToolId}
                  drawings={drawingsStore.drawings}
                  selectedDrawingId={selectedDrawingId}
                  onSelectDrawing={(id) => {
                    setSelectedDrawingId(id);
                    if (!id) setIsEditingLabel(false);
                  }}
                  onToolComplete={handleToolComplete}
                  onCreateDrawing={drawingsStore.create}
                  onUpdateDrawing={drawingsStore.update}
                  onDeleteDrawing={drawingsStore.remove}
                  onRequestAnnotationEdit={handleRequestAnnotationEdit}
                  onRegisterCancelDraft={handleRegisterCancelDraft}
                />
                {showFavoritesBar && favorites.length > 0 && (
                  <FavoritesFloatingBar
                    favorites={favorites}
                    activeToolId={activeToolId}
                    onSelectTool={handleSelectTool}
                  />
                )}
                {selectedDrawing && (
                  <DrawingInspectorBar
                    key={selectedDrawing.id}
                    drawing={selectedDrawing}
                    isEditingLabel={isEditingLabel}
                    onSetEditingLabel={setIsEditingLabel}
                    onUpdate={drawingsStore.update}
                    onDelete={drawingsStore.remove}
                    onClose={() => {
                      setSelectedDrawingId(null);
                      setIsEditingLabel(false);
                    }}
                  />
                )}
              </>
            )}
            {drawingsStore.error && (
              <div
                role="alert"
                className="absolute bottom-3 left-3 z-30 flex items-center gap-2 rounded border border-down bg-background px-3 py-1.5 text-xs text-down-text shadow-md"
              >
                <span>{drawingsStore.error}</span>
                <button
                  type="button"
                  onClick={drawingsStore.clearError}
                  className="font-semibold hover:underline"
                >
                  Dismiss
                </button>
              </div>
            )}
            {feed.status === "reconnecting" && bars !== null && (
              <ReconnectBanner
                lastCandleAt={lastCandleAt}
                retryIn={retryIn}
                onRetryNow={feed.retryNow}
              />
            )}
          </div>
          <footer className="flex h-7 shrink-0 items-center justify-between border-t border-line bg-surface px-3 font-mono text-[11px] text-muted">
            <div className="flex items-center gap-3">
              <span>{bars ? `${bars.length} candles` : ""}</span>
              <span>
                {drawingsStore.loading
                  ? "Loading drawings…"
                  : drawingsStore.saving
                    ? "Saving drawing…"
                    : `${drawingsStore.drawings.length} drawings`}
              </span>
            </div>
            <span>{now ? formatUtcClock(now) : ""}</span>
          </footer>
        </main>

        <aside className="hidden w-80 shrink-0 flex-col border-l border-line bg-surface md:flex">
          <WatchlistPanel current={symbol} markets={markets} onSelect={selectSymbol} />
          <QuoteCard symbol={symbol} market={market} stats={stats} />
        </aside>
      </div>

      {isPickerOpen && (
        <SymbolPicker
          markets={markets}
          marketsError={marketsError}
          current={symbol}
          onSelect={selectSymbol}
          onClose={() => setPickerOpen(false)}
        />
      )}
    </div>
  );
}
