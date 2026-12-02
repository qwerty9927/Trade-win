"use client";

import { useRef, useState } from "react";

import { ToolIcon } from "@/features/drawings/components/ToolIcons";
import { type AnyRailToolId, getToolDefinition } from "@/features/drawings/utils/toolCatalog";

interface Props {
  readonly favorites: readonly AnyRailToolId[];
  readonly activeToolId: AnyRailToolId;
  readonly onSelectTool: (toolId: AnyRailToolId) => void;
}

/** Draggable 38px floating favorites bar rendered over the chart canvas. */
export function FavoritesFloatingBar({ favorites, activeToolId, onSelectTool }: Props) {
  const [position, setPosition] = useState({ x: 340, y: 10 });
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null,
  );

  if (favorites.length === 0) return null;

  return (
    <div
      data-testid="favorites-floating-bar"
      style={{ left: `${position.x}px`, top: `${position.y}px` }}
      className="absolute z-30 flex h-[38px] items-center gap-0.5 rounded-md border border-line bg-background/95 px-1 shadow-md backdrop-blur-xs"
    >
      <div
        role="presentation"
        title="Drag favorites bar"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          dragRef.current = {
            startX: event.clientX,
            startY: event.clientY,
            origX: position.x,
            origY: position.y,
          };
        }}
        onPointerMove={(event) => {
          const drag = dragRef.current;
          if (!drag) return;
          setPosition({
            x: Math.max(8, drag.origX + (event.clientX - drag.startX)),
            y: Math.max(8, drag.origY + (event.clientY - drag.startY)),
          });
        }}
        onPointerUp={() => {
          dragRef.current = null;
        }}
        className="flex h-7 w-4 cursor-grab items-center justify-center text-muted active:cursor-grabbing"
      >
        <svg viewBox="0 0 8 14" className="h-3.5 w-2" fill="currentColor" aria-hidden="true">
          <circle cx="2" cy="3" r="1" />
          <circle cx="6" cy="3" r="1" />
          <circle cx="2" cy="7" r="1" />
          <circle cx="6" cy="7" r="1" />
          <circle cx="2" cy="11" r="1" />
          <circle cx="6" cy="11" r="1" />
        </svg>
      </div>

      {favorites.map((toolId) => {
        const def = getToolDefinition(toolId);
        const isActive = activeToolId === toolId;
        return (
          <button
            key={toolId}
            type="button"
            title={def.shortcut ? `${def.label} (${def.shortcut})` : def.label}
            aria-label={def.label}
            aria-pressed={isActive}
            onClick={() => onSelectTool(toolId)}
            className={`flex h-8 w-8 items-center justify-center rounded transition-colors ${
              isActive
                ? "bg-surface-3 text-foreground"
                : "text-subtle hover:bg-surface-2 hover:text-foreground"
            }`}
          >
            <ToolIcon id={toolId} className="h-4 w-4" />
          </button>
        );
      })}
    </div>
  );
}
