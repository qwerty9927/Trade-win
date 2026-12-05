"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { ChartHeader } from "@/features/chart/components/header/ChartHeader";
import { ChartError, ChartSkeleton } from "@/features/chart/components/overlays/ChartStates";
import { Legend } from "@/features/chart/components/overlays/Legend";
import { ReconnectBanner } from "@/features/chart/components/overlays/ReconnectBanner";
import { type EntryLine, PriceChart } from "@/features/chart/components/price-chart/PriceChart";
import { type SidePanelTab, SidePanelTabs } from "@/features/chart/components/SidePanelTabs";
import { useChartTimeZone, writeChartTimeZone } from "@/features/chart/hooks/useChartTimeZone";
import { useLiveBars } from "@/features/chart/hooks/useLiveBars";
import { useLiveFeed } from "@/features/chart/hooks/useLiveFeed";
import { useMarketData } from "@/features/chart/hooks/useMarketData";
import { useOlderBars } from "@/features/chart/hooks/useOlderBars";
import { tickerToStats } from "@/features/chart/utils/liveFeed";
import { formatClock, formatTimeOfDay, resolveTimeZone } from "@/features/chart/utils/timeZone";
import {
  type AnyRailToolId,
  DrawingInspectorBar,
  DrawingRail,
  FavoritesFloatingBar,
  useDrawingFavorites,
  useDrawingsStore,
  usePositionAccount,
  writeFavorites,
  writePositionAccount,
} from "@/features/drawings";
import { QuoteCard, SymbolPicker, WatchlistPanel } from "@/features/markets";
import { type FuturesPositionStore, PnlPanel, fillBoxes, useFuturesPosition } from "@/features/pnl";
import { useNow } from "@/hooks/useNow";
import { type ChartBar, lastBar, mergeOlderBars } from "@/lib/market/candles";
import { chartHref } from "@/lib/market/chartParams";
import { type Interval, intervalSeconds } from "@/lib/market/intervals";
import { formatPrice } from "@/lib/utils/format";
import type { Market } from "@/types/market";

const DAY_SECONDS = 86_400;

type Props = {
  readonly markets: readonly Market[];
  readonly marketsError: string | null;
  readonly initialSymbol: string;
  readonly initialInterval: Interval;
};

/** The /chart workspace: toolbar, Group 1 drawing rail, live chart with legend, status bar and right-hand sidebar. */
export function ChartView({ markets, marketsError, initialSymbol, initialInterval }: Props) {
  const [symbol, setSymbol] = useState(initialSymbol);
  const [interval, setChartInterval] = useState(initialInterval);
  const [isPickerOpen, setPickerOpen] = useState(false);
  const [hovered, setHovered] = useState<ChartBar | null>(null);

  const [activeToolId, setActiveToolId] = useState<AnyRailToolId>("cursor_cross");
  const [sideTab, setSideTab] = useState<SidePanelTab>("watchlist");
  const [lastCursorToolId, setLastCursorToolId] = useState<AnyRailToolId>("cursor_cross");
  const [showFavoritesBar, setShowFavoritesBar] = useState(true);
  const [valuesTooltipOnLongPress, setValuesTooltipOnLongPress] = useState(true);
  const [selectedDrawingId, setSelectedDrawingId] = useState<string | null>(null);
  const [isEditingLabel, setIsEditingLabel] = useState(false);
  const cancelDraftRef = useRef<() => void>(() => {});

  const favorites = useDrawingFavorites();
  const positionAccount = usePositionAccount();
  const timeZoneChoice = useChartTimeZone();
  const timeZone = resolveTimeZone(timeZoneChoice);

  const { data, retry } = useMarketData(symbol, interval);
  const history = data.status === "ready" ? data.bars : null;
  const { bars: liveBars, onTrade } = useLiveBars(history, interval);
  const { olderBars, loadOlder } = useOlderBars(symbol, interval, history);
  const bars = useMemo(
    () => (liveBars ? mergeOlderBars(olderBars, liveBars) : null),
    [olderBars, liveBars],
  );
  const handlers = useMemo(() => ({ onTrade, onResync: retry }), [onTrade, retry]);
  const feed = useLiveFeed(symbol, handlers);
  const drawingsStore = useDrawingsStore(symbol);
  const futuresPosition = useFuturesPosition(symbol);
  const positionBoxes = useMemo(
    () => fillBoxes(futuresPosition.fills, intervalSeconds(interval)),
    [futuresPosition.fills, interval],
  );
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
  const lastCandleAt = latest ? formatTimeOfDay(latest.time, timeZone) : null;

  const selectedDrawing =
    drawingsStore.drawings.find((d) => d.id === selectedDrawingId) ?? null;
  const lastPrice = stats ? Number(stats.last) : (latest?.close ?? null);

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

  const handleToggleDrawingVisible = useCallback(
    (drawingId: string, visible: boolean) => {
      if (!visible && selectedDrawingId === drawingId) {
        setSelectedDrawingId(null);
        setIsEditingLabel(false);
      }
      void drawingsStore.update(drawingId, { visible });
    },
    [drawingsStore, selectedDrawingId],
  );

  const handleSetAllVisible = useCallback(
    (visible: boolean) => {
      if (!visible) {
        setSelectedDrawingId(null);
        setIsEditingLabel(false);
      }
      void drawingsStore.setAllVisible(visible);
    },
    [drawingsStore],
  );

  const handleDeleteDrawing = useCallback(
    (drawingId: string) => {
      if (selectedDrawingId === drawingId) {
        setSelectedDrawingId(null);
        setIsEditingLabel(false);
      }
      void drawingsStore.remove(drawingId);
    },
    [drawingsStore, selectedDrawingId],
  );

  const handleClearAllDrawings = useCallback(async () => {
    const cleared = await drawingsStore.clearAll();
    if (cleared) {
      setSelectedDrawingId(null);
      setIsEditingLabel(false);
    }
    return cleared;
  }, [drawingsStore]);

  return (
    <div className="flex h-dvh flex-col bg-background text-foreground">
      <ChartHeader
        symbol={symbol}
        interval={interval}
        feedStatus={feed.status}
        retryIn={retryIn}
        onOpenPicker={() => setPickerOpen(true)}
        onSelectInterval={selectInterval}
        timeZone={timeZoneChoice}
        onSelectTimeZone={writeChartTimeZone}
        onReload={retry}
      />

      <div className="flex min-h-0 flex-1">
        <DrawingRail
          symbol={symbol}
          drawings={drawingsStore.drawings}
          drawingsSaving={drawingsStore.saving}
          selectedDrawingId={selectedDrawingId}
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
          onSelectDrawing={(id) => {
            setSelectedDrawingId(id);
            if (!id) setIsEditingLabel(false);
          }}
          onToggleDrawingVisible={handleToggleDrawingVisible}
          onSetAllVisible={handleSetAllVisible}
          onDeleteDrawing={handleDeleteDrawing}
          onClearAllDrawings={handleClearAllDrawings}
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
                  positionAccount={positionAccount}
                  onNeedOlderBars={loadOlder}
                  entryLine={entryLineOf(futuresPosition)}
                  timeZone={timeZone}
                  isIntraday={intervalSeconds(interval) < DAY_SECONDS}
                  fillBoxes={positionBoxes}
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
                    positionAccount={positionAccount}
                    onChangePositionAccount={writePositionAccount}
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
            <span>{now ? formatClock(now, timeZone) : ""}</span>
          </footer>
        </main>

        <aside className="hidden w-80 lg:w-96 shrink-0 flex-col border-l border-line bg-surface md:flex">
          <SidePanelTabs value={sideTab} onChange={setSideTab} />
          {/* Both panels stay mounted so switching tabs keeps calculator inputs and loaded watchlists. */}
          <div
            id="side-panel-watchlist"
            role="tabpanel"
            aria-labelledby="side-tab-watchlist"
            hidden={sideTab !== "watchlist"}
            className="min-h-0 flex-1 flex-col data-[shown]:flex"
            data-shown={sideTab === "watchlist" || undefined}
          >
            <WatchlistPanel
              current={symbol}
              markets={markets}
              marketsError={marketsError}
              onSelect={selectSymbol}
            />
          </div>
          <div
            id="side-panel-pnl"
            role="tabpanel"
            aria-labelledby="side-tab-pnl"
            hidden={sideTab !== "pnl"}
            className="min-h-0 flex-1 flex-col data-[shown]:flex"
            data-shown={sideTab === "pnl" || undefined}
          >
            <PnlPanel
              key={symbol}
              symbol={symbol}
              priceIncrement={market?.price_increment}
              lastPrice={lastPrice}
              futuresPosition={futuresPosition}
            />
          </div>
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

/** Dashed line at your recorded futures position's average entry, if one is open. */
function entryLineOf({ position }: FuturesPositionStore): EntryLine | null {
  if (!position || position.side === "FLAT" || position.entry_price === null) return null;
  const price = Number(position.entry_price);
  if (!(price > 0)) return null;
  return { price, side: position.side === "LONG" ? "long" : "short" };
}
