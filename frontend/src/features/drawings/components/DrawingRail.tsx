"use client";

import { useEffect, useRef, useState } from "react";

import { DrawingsManagerPopover } from "@/features/drawings/components/DrawingsManagerPopover";
import { ToolFlyout } from "@/features/drawings/components/ToolFlyout";
import { ToolSlotButton } from "@/features/drawings/components/ToolSlotButton";
import type { ChartDrawing } from "@/features/drawings/types/drawing";
import {
  type AnyRailToolId,
  GROUP_1_SLOTS,
  type ToolSlotId,
  getToolDefinition,
  matchToolShortcut,
} from "@/features/drawings/utils/toolCatalog";
import { summarizeDrawingVisibility } from "@/features/drawings/utils/visibility";

interface Props {
  readonly symbol: string;
  readonly drawings: readonly ChartDrawing[];
  readonly drawingsSaving: boolean;
  readonly selectedDrawingId: string | null;
  readonly activeToolId: AnyRailToolId;
  readonly favorites: readonly AnyRailToolId[];
  readonly showFavoritesBar: boolean;
  readonly valuesTooltipOnLongPress: boolean;
  readonly onSelectTool: (toolId: AnyRailToolId) => void;
  readonly onToggleFavorite: (toolId: AnyRailToolId) => void;
  readonly onToggleShowFavoritesBar: () => void;
  readonly onToggleLongPressTooltip: () => void;
  readonly onCancelActiveDraft: () => void;
  readonly onSelectDrawing: (drawingId: string | null) => void;
  readonly onToggleDrawingVisible: (drawingId: string, visible: boolean) => void;
  readonly onSetAllVisible: (visible: boolean) => void;
  readonly onDeleteDrawing: (drawingId: string) => void;
  readonly onClearAllDrawings: () => Promise<boolean>;
}

const DEFAULT_LAST_USED: Record<ToolSlotId, AnyRailToolId> = {
  cursors: "cursor_cross",
  trend: "trendline",
  fib_gann: "fib_retracement",
  forecast_measure: "long_position",
  shapes: "rectangle",
  annotations: "text",
};

/** TradingView-style 52px Group 1 left drawing rail (Slots 1–7) and per-product drawing controls. */
export function DrawingRail({
  symbol,
  drawings,
  drawingsSaving,
  selectedDrawingId,
  activeToolId,
  favorites,
  showFavoritesBar,
  valuesTooltipOnLongPress,
  onSelectTool,
  onToggleFavorite,
  onToggleShowFavoritesBar,
  onToggleLongPressTooltip,
  onCancelActiveDraft,
  onSelectDrawing,
  onToggleDrawingVisible,
  onSetAllVisible,
  onDeleteDrawing,
  onClearAllDrawings,
}: Props) {
  const [openSlotId, setOpenSlotId] = useState<ToolSlotId | null>(null);
  const [managerOpen, setManagerOpen] = useState(false);
  const [confirmingSymbol, setConfirmingSymbol] = useState<string | null>(null);
  const [lastUsedBySlot, setLastUsedBySlot] =
    useState<Record<ToolSlotId, AnyRailToolId>>(DEFAULT_LAST_USED);
  const railRef = useRef<HTMLDivElement>(null);
  const railHideAllRef = useRef<HTMLInputElement>(null);

  const activeDef = getToolDefinition(activeToolId);
  const favoriteSet = new Set(favorites);
  const summary = summarizeDrawingVisibility(drawings);
  const confirmingClear = confirmingSymbol === symbol;

  useEffect(() => {
    if (railHideAllRef.current) {
      railHideAllRef.current.indeterminate = summary.someHidden;
    }
  }, [summary.someHidden]);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (railRef.current && !railRef.current.contains(event.target as Node)) {
        setOpenSlotId(null);
        setManagerOpen(false);
        setConfirmingSymbol(null);
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    return () => window.removeEventListener("pointerdown", onPointerDown);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;

      if (event.key === "Escape") {
        setOpenSlotId(null);
        setManagerOpen(false);
        setConfirmingSymbol(null);
        onCancelActiveDraft();
        return;
      }
      const matched = matchToolShortcut(event);
      if (matched) {
        event.preventDefault();
        const def = getToolDefinition(matched);
        setLastUsedBySlot((prev) => ({ ...prev, [def.slotId]: matched }));
        onSelectTool(matched);
        setOpenSlotId(null);
        setManagerOpen(false);
        setConfirmingSymbol(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onSelectTool, onCancelActiveDraft]);

  const handleSelectFromFlyout = (toolId: AnyRailToolId) => {
    const def = getToolDefinition(toolId);
    setLastUsedBySlot((prev) => ({ ...prev, [def.slotId]: toolId }));
    onSelectTool(toolId);
    setOpenSlotId(null);
  };

  const handleToggleAllHidden = () => {
    if (drawings.length === 0 || drawingsSaving) return;
    onSetAllVisible(summary.allHidden);
  };

  const handleConfirmClearAll = async () => {
    const cleared = await onClearAllDrawings();
    if (cleared) {
      setConfirmingSymbol(null);
      setManagerOpen(false);
    }
  };

  const openSlotIndex = GROUP_1_SLOTS.findIndex((s) => s.id === openSlotId);
  const openSlot = openSlotIndex >= 0 ? GROUP_1_SLOTS[openSlotIndex] : null;

  return (
    <nav
      ref={railRef}
      aria-label="Drawing tools"
      data-testid="drawing-rail"
      className="relative flex w-[52px] shrink-0 flex-col items-center border-r border-line bg-background py-1.5 select-none"
    >
      {GROUP_1_SLOTS.map((slot) => {
        const displayToolId =
          activeDef.slotId === slot.id ? activeToolId : lastUsedBySlot[slot.id];
        const displayDef = getToolDefinition(displayToolId);
        return (
          <ToolSlotButton
            key={slot.id}
            slotId={slot.id}
            toolId={displayToolId}
            label={displayDef.label}
            shortcut={displayDef.shortcut}
            isActive={activeDef.slotId === slot.id}
            isFlyoutOpen={openSlotId === slot.id}
            onSelect={() => {
              onSelectTool(displayToolId);
              setOpenSlotId(null);
              setManagerOpen(false);
            }}
            onToggleFlyout={() => {
              setManagerOpen(false);
              setConfirmingSymbol(null);
              setOpenSlotId((prev) => (prev === slot.id ? null : slot.id));
            }}
          />
        );
      })}

      <div aria-hidden="true" className="my-1.5 h-px w-7 bg-line" />

      <div className="mt-auto flex flex-col items-center gap-1">
        {favorites.length > 0 && (
          <button
            type="button"
            onClick={onToggleShowFavoritesBar}
            aria-label="Show Favorite Drawing Tools Toolbar"
            aria-pressed={showFavoritesBar}
            title="Show Favorite Drawing Tools Toolbar"
            data-testid="toggle-favorites-bar"
            className={`flex h-[34px] w-[38px] items-center justify-center rounded-md text-base transition-colors ${
              showFavoritesBar
                ? "bg-foreground text-background"
                : "text-subtle hover:bg-surface-2 hover:text-foreground"
            }`}
          >
            ☆
          </button>
        )}

        <div aria-hidden="true" className="my-0.5 h-px w-7 bg-line" />

        <label
          title={
            drawings.length === 0
              ? `No drawings on ${symbol}`
              : summary.allHidden
                ? `Show all drawings (${symbol})`
                : `Hide all drawings (${symbol})`
          }
          className={`flex h-[38px] w-[38px] flex-col items-center justify-center gap-0.5 rounded-md text-[9px] font-medium transition-colors ${
            drawings.length === 0 || drawingsSaving
              ? "cursor-not-allowed text-muted opacity-40"
              : summary.allHidden
                ? "cursor-pointer bg-surface-3 text-foreground"
                : "cursor-pointer text-subtle hover:bg-surface-2 hover:text-foreground"
          }`}
        >
          <input
            ref={railHideAllRef}
            type="checkbox"
            checked={summary.allHidden}
            disabled={drawings.length === 0 || drawingsSaving}
            onChange={handleToggleAllHidden}
            aria-label={`Hide all drawings for ${symbol}`}
            data-testid="rail-hide-all-checkbox"
            className="h-3.5 w-3.5 accent-foreground"
          />
          <span>Hide</span>
        </label>

        <button
          type="button"
          onClick={() => {
            setOpenSlotId(null);
            setConfirmingSymbol(null);
            setManagerOpen((prev) => !prev);
          }}
          aria-label={`Manage drawings for ${symbol}`}
          aria-expanded={managerOpen}
          title={`Drawings list (${symbol})`}
          data-testid="rail-drawings-manager"
          className={`relative flex h-[34px] w-[38px] items-center justify-center rounded-md transition-colors ${
            managerOpen
              ? "bg-surface-3 text-foreground"
              : "text-subtle hover:bg-surface-2 hover:text-foreground"
          }`}
        >
          <svg
            viewBox="0 0 20 20"
            className="h-4 w-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="m10 3.5 6.5 3.5L10 10.5 3.5 7z" />
            <path d="m3.5 10.5 6.5 3.5 6.5-3.5" />
            <path d="m3.5 13.8 6.5 3.5 6.5-3.5" />
          </svg>
          {drawings.length > 0 && (
            <span
              className={`absolute right-0.5 top-0.5 min-w-[14px] rounded-full px-1 text-center font-mono text-[9px] leading-[14px] ${
                summary.hiddenCount > 0
                  ? "bg-foreground text-background"
                  : "bg-surface-2 text-subtle"
              }`}
            >
              {drawings.length}
            </span>
          )}
        </button>

        <button
          type="button"
          disabled={drawings.length === 0 || drawingsSaving}
          onClick={() => {
            setOpenSlotId(null);
            setConfirmingSymbol(symbol);
            setManagerOpen(true);
          }}
          aria-label={`Remove all drawings for ${symbol}`}
          title={`Remove all drawings (${symbol})`}
          data-testid="rail-remove-all"
          className="flex h-[34px] w-[38px] items-center justify-center rounded-md text-subtle transition-colors hover:bg-down-soft hover:text-down-text disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-subtle"
        >
          <svg
            viewBox="0 0 20 20"
            className="h-4 w-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M3.5 5.5h13" />
            <path d="M8 5.5V3.8h4v1.7" />
            <path d="M5.5 5.5 6.3 16a1 1 0 0 0 1 .9h5.4a1 1 0 0 0 1-.9l.8-10.5" />
            <path d="M8.5 8.8v5M11.5 8.8v5" />
          </svg>
        </button>
      </div>

      {openSlot && (
        <ToolFlyout
          slot={openSlot}
          activeToolId={activeToolId}
          favorites={favoriteSet}
          valuesTooltipOnLongPress={valuesTooltipOnLongPress}
          anchorTopPx={6 + openSlotIndex * 38}
          onSelectTool={handleSelectFromFlyout}
          onToggleFavorite={onToggleFavorite}
          onToggleLongPressTooltip={onToggleLongPressTooltip}
        />
      )}

      {managerOpen && (
        <DrawingsManagerPopover
          symbol={symbol}
          drawings={drawings}
          summary={summary}
          saving={drawingsSaving}
          selectedDrawingId={selectedDrawingId}
          confirmingClear={confirmingClear}
          onToggleAllHidden={handleToggleAllHidden}
          onToggleDrawingVisible={onToggleDrawingVisible}
          onSelectDrawing={(id) => onSelectDrawing(id)}
          onDeleteDrawing={onDeleteDrawing}
          onRequestConfirmClear={() => setConfirmingSymbol(symbol)}
          onCancelConfirmClear={() => setConfirmingSymbol(null)}
          onConfirmClearAll={() => void handleConfirmClearAll()}
          onClose={() => {
            setManagerOpen(false);
            setConfirmingSymbol(null);
          }}
        />
      )}
    </nav>
  );
}
