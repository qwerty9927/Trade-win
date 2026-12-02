"use client";

import { useState } from "react";

import { ToolIcon } from "@/features/drawings/components/ToolIcons";
import type { AnyRailToolId, ToolSlotSpec } from "@/features/drawings/utils/toolCatalog";

interface Props {
  readonly slot: ToolSlotSpec;
  readonly activeToolId: AnyRailToolId;
  readonly favorites: ReadonlySet<AnyRailToolId>;
  readonly valuesTooltipOnLongPress: boolean;
  readonly anchorTopPx: number;
  readonly onSelectTool: (toolId: AnyRailToolId) => void;
  readonly onToggleFavorite: (toolId: AnyRailToolId) => void;
  readonly onToggleLongPressTooltip: () => void;
}

/** Categorized flyout menu anchored beside its left-rail slot. */
export function ToolFlyout({
  slot,
  activeToolId,
  favorites,
  valuesTooltipOnLongPress,
  anchorTopPx,
  onSelectTool,
  onToggleFavorite,
  onToggleLongPressTooltip,
}: Props) {
  const [helpOpenId, setHelpOpenId] = useState<AnyRailToolId | null>(null);

  return (
    <div
      role="menu"
      aria-label={slot.label}
      data-testid={`tool-flyout-${slot.id}`}
      style={{ top: `${Math.max(8, Math.min(anchorTopPx, 240))}px` }}
      className="absolute left-[53px] z-50 max-h-[calc(100dvh-76px)] min-w-[248px] max-w-[340px] overflow-y-auto rounded-lg border border-line bg-background py-1.5 shadow-xl"
    >
      {slot.groups.map((group, groupIndex) => (
        <div key={group.header ?? `group-${groupIndex}`}>
          {groupIndex > 0 && <div className="my-1 border-t border-line" />}
          {group.header && (
            <p className="px-3 pb-1 pt-1.5 text-[10px] font-semibold tracking-wider text-muted uppercase">
              {group.header}
            </p>
          )}
          {group.tools.map((tool) => {
            const isSelected = activeToolId === tool.id;
            const isFav = favorites.has(tool.id);
            const showHelp = helpOpenId === tool.id;
            return (
              <div key={tool.id} className="px-1">
                <div
                  className={`group/row flex items-center gap-2 rounded-md px-2 py-1.5 text-xs transition-colors ${
                    isSelected
                      ? "bg-surface-2 font-medium text-foreground"
                      : "text-foreground hover:bg-surface-2"
                  }`}
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => onSelectTool(tool.id)}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                  >
                    <ToolIcon id={tool.id} className="h-4 w-4 shrink-0 text-subtle" />
                    <span className="truncate">{tool.label}</span>
                  </button>

                  {tool.shortcut && (
                    <kbd className="shrink-0 font-mono text-[10px] text-muted">
                      {tool.shortcut}
                    </kbd>
                  )}

                  <button
                    type="button"
                    aria-label={`${tool.label} help`}
                    onClick={(event) => {
                      event.stopPropagation();
                      setHelpOpenId((prev) => (prev === tool.id ? null : tool.id));
                    }}
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded text-[11px] text-muted hover:bg-surface-3 hover:text-foreground ${
                      showHelp ? "opacity-100" : "opacity-0 group-hover/row:opacity-100"
                    }`}
                  >
                    ?
                  </button>

                  {slot.allowFavorites && (
                    <button
                      type="button"
                      aria-label={isFav ? "Remove from favorites" : "Add to favorites"}
                      aria-pressed={isFav}
                      onClick={(event) => {
                        event.stopPropagation();
                        onToggleFavorite(tool.id);
                      }}
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded text-xs transition-opacity hover:bg-surface-3 ${
                        isFav
                          ? "text-accent opacity-100"
                          : "text-muted opacity-0 group-hover/row:opacity-100"
                      }`}
                    >
                      {isFav ? "★" : "☆"}
                    </button>
                  )}
                </div>
                {showHelp && (
                  <p className="mx-2 mb-1 rounded bg-surface px-2 py-1 text-[11px] text-subtle">
                    {tool.helpText}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      ))}

      {slot.id === "cursors" && (
        <div className="mt-1 border-t border-line px-3 pt-2 pb-1">
          <button
            type="button"
            role="switch"
            aria-checked={valuesTooltipOnLongPress}
            onClick={onToggleLongPressTooltip}
            className="flex w-full items-center justify-between gap-3 py-1 text-left text-xs text-foreground"
          >
            <span>Values tooltip on long press</span>
            <span
              className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors ${
                valuesTooltipOnLongPress ? "bg-foreground" : "bg-surface-3"
              }`}
            >
              <span
                className={`inline-block h-3 w-3 rounded-full bg-background transition-transform ${
                  valuesTooltipOnLongPress ? "translate-x-3.5" : "translate-x-0.5"
                }`}
              />
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
