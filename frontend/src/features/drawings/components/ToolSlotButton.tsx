"use client";

import { ToolIcon } from "@/features/drawings/components/ToolIcons";
import type { AnyRailToolId, ToolSlotId } from "@/features/drawings/utils/toolCatalog";

interface Props {
  readonly slotId: ToolSlotId;
  readonly toolId: AnyRailToolId;
  readonly label: string;
  readonly shortcut?: string;
  readonly isActive: boolean;
  readonly isFlyoutOpen: boolean;
  readonly onSelect: () => void;
  readonly onToggleFlyout: () => void;
}

/** 52×38px split rail slot matching TradingView Group 1 hover & active geometry. */
export function ToolSlotButton({
  slotId,
  toolId,
  label,
  shortcut,
  isActive,
  isFlyoutOpen,
  onSelect,
  onToggleFlyout,
}: Props) {
  return (
    <div className="group relative flex h-[38px] w-[52px] items-center justify-center">
      <button
        type="button"
        onClick={onSelect}
        aria-label={label}
        aria-pressed={isActive}
        data-testid={`tool-slot-${slotId}`}
        className={`flex h-[34px] w-[38px] items-center justify-center rounded-md transition-colors ${
          isActive
            ? "bg-surface-3 text-foreground"
            : "text-subtle hover:bg-surface-2 hover:text-foreground"
        }`}
      >
        <ToolIcon id={toolId} />
      </button>

      <button
        type="button"
        onClick={onToggleFlyout}
        aria-label={`${label} menu`}
        aria-expanded={isFlyoutOpen}
        data-testid={`tool-flyout-trigger-${slotId}`}
        className={`absolute right-0 top-[2px] flex h-[34px] w-[11px] items-center justify-center rounded-r-md text-muted transition-opacity hover:bg-surface-2 hover:text-foreground ${
          isFlyoutOpen ? "bg-surface-2 opacity-100" : "opacity-0 group-hover:opacity-100"
        }`}
      >
        <svg viewBox="0 0 8 12" className="h-2.5 w-1.5" fill="none" stroke="currentColor" strokeWidth={1.6}>
          {isFlyoutOpen ? <path d="M5.5 2 1.5 6l4 4" /> : <path d="M2.5 2 6.5 6l-4 4" />}
        </svg>
      </button>

      {!isFlyoutOpen && (
        <div
          role="tooltip"
          className="pointer-events-none absolute left-[56px] top-1/2 z-40 hidden -translate-y-1/2 items-center gap-2 whitespace-nowrap rounded bg-foreground px-2 py-1 text-[11px] font-medium text-background shadow-md group-hover:flex"
        >
          <span>{label}</span>
          {shortcut && (
            <kbd className="rounded bg-background/15 px-1 py-0.5 font-mono text-[10px]">
              {shortcut}
            </kbd>
          )}
        </div>
      )}
    </div>
  );
}
