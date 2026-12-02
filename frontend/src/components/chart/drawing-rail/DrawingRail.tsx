"use client";

import { useEffect, useRef, useState } from "react";

import { ToolFlyout } from "@/components/chart/drawing-rail/ToolFlyout";
import { ToolSlotButton } from "@/components/chart/drawing-rail/ToolSlotButton";
import {
  type AnyRailToolId,
  GROUP_1_SLOTS,
  type ToolSlotId,
  getToolDefinition,
  matchToolShortcut,
} from "@/lib/drawings/catalog";

interface Props {
  readonly activeToolId: AnyRailToolId;
  readonly favorites: readonly AnyRailToolId[];
  readonly showFavoritesBar: boolean;
  readonly valuesTooltipOnLongPress: boolean;
  readonly onSelectTool: (toolId: AnyRailToolId) => void;
  readonly onToggleFavorite: (toolId: AnyRailToolId) => void;
  readonly onToggleShowFavoritesBar: () => void;
  readonly onToggleLongPressTooltip: () => void;
  readonly onCancelActiveDraft: () => void;
}

const DEFAULT_LAST_USED: Record<ToolSlotId, AnyRailToolId> = {
  cursors: "cursor_cross",
  trend: "trendline",
  fib_gann: "fib_retracement",
  patterns: "xabcd_pattern",
  forecast_measure: "long_position",
  shapes: "brush",
  annotations: "text",
};

/** TradingView-style 52px Group 1 left drawing rail (Slots 1–7). */
export function DrawingRail({
  activeToolId,
  favorites,
  showFavoritesBar,
  valuesTooltipOnLongPress,
  onSelectTool,
  onToggleFavorite,
  onToggleShowFavoritesBar,
  onToggleLongPressTooltip,
  onCancelActiveDraft,
}: Props) {
  const [openSlotId, setOpenSlotId] = useState<ToolSlotId | null>(null);
  const [lastUsedBySlot, setLastUsedBySlot] =
    useState<Record<ToolSlotId, AnyRailToolId>>(DEFAULT_LAST_USED);
  const railRef = useRef<HTMLDivElement>(null);

  const activeDef = getToolDefinition(activeToolId);
  const favoriteSet = new Set(favorites);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (railRef.current && !railRef.current.contains(event.target as Node)) {
        setOpenSlotId(null);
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
            }}
            onToggleFlyout={() =>
              setOpenSlotId((prev) => (prev === slot.id ? null : slot.id))
            }
          />
        );
      })}

      <div aria-hidden="true" className="my-1.5 h-px w-7 bg-line" />

      {favorites.length > 0 && (
        <button
          type="button"
          onClick={onToggleShowFavoritesBar}
          aria-label="Show Favorite Drawing Tools Toolbar"
          aria-pressed={showFavoritesBar}
          title="Show Favorite Drawing Tools Toolbar"
          data-testid="toggle-favorites-bar"
          className={`mt-auto flex h-[34px] w-[38px] items-center justify-center rounded-md text-base transition-colors ${
            showFavoritesBar
              ? "bg-foreground text-background"
              : "text-subtle hover:bg-surface-2 hover:text-foreground"
          }`}
        >
          ☆
        </button>
      )}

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
    </nav>
  );
}
