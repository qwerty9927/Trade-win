"use client";

import { useEffect, useRef } from "react";

import { ToolIcon } from "@/features/drawings/components/ToolIcons";
import type { ChartDrawing } from "@/features/drawings/types/drawing";
import { getToolDefinition } from "@/features/drawings/utils/toolCatalog";
import {
  type DrawingVisibilitySummary,
  describeHideAllAction,
  formatDrawingRowDetail,
} from "@/features/drawings/utils/visibility";

interface Props {
  readonly symbol: string;
  readonly drawings: readonly ChartDrawing[];
  readonly summary: DrawingVisibilitySummary;
  readonly saving: boolean;
  readonly selectedDrawingId: string | null;
  readonly confirmingClear: boolean;
  readonly onToggleAllHidden: () => void;
  readonly onToggleDrawingVisible: (drawingId: string, visible: boolean) => void;
  readonly onSelectDrawing: (drawingId: string) => void;
  readonly onDeleteDrawing: (drawingId: string) => void;
  readonly onRequestConfirmClear: () => void;
  readonly onCancelConfirmClear: () => void;
  readonly onConfirmClearAll: () => void;
  readonly onClose: () => void;
}

/** Popover listing the active product's drawings with per-drawing hide checkboxes and bulk clear. */
export function DrawingsManagerPopover({
  symbol,
  drawings,
  summary,
  saving,
  selectedDrawingId,
  confirmingClear,
  onToggleAllHidden,
  onToggleDrawingVisible,
  onSelectDrawing,
  onDeleteDrawing,
  onRequestConfirmClear,
  onCancelConfirmClear,
  onConfirmClearAll,
  onClose,
}: Props) {
  const masterCheckboxRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (masterCheckboxRef.current) {
      masterCheckboxRef.current.indeterminate = summary.someHidden;
    }
  }, [summary.someHidden]);

  return (
    <div
      role="dialog"
      aria-label={`${symbol} drawings`}
      data-testid="drawings-manager-popover"
      className="absolute bottom-1.5 left-[53px] z-50 flex w-[296px] flex-col rounded-lg border border-line bg-background shadow-xl"
    >
      <div className="flex items-center justify-between border-b border-line px-3 py-2">
        <div className="flex items-baseline gap-1.5">
          <span className="text-xs font-semibold text-foreground">{symbol} Drawings</span>
          <span className="font-mono text-[11px] text-muted">({drawings.length})</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close drawings list"
          className="flex h-5 w-5 items-center justify-center rounded text-xs text-muted hover:bg-surface-2 hover:text-foreground"
        >
          ×
        </button>
      </div>

      <label
        title={describeHideAllAction(summary, symbol)}
        className={`flex items-center justify-between border-b border-line px-3 py-2 text-xs ${
          drawings.length === 0 || saving
            ? "cursor-not-allowed opacity-50"
            : "cursor-pointer hover:bg-surface-2"
        }`}
      >
        <span className="flex items-center gap-2 text-foreground">
          <input
            ref={masterCheckboxRef}
            type="checkbox"
            checked={summary.allHidden}
            disabled={drawings.length === 0 || saving}
            onChange={onToggleAllHidden}
            aria-label={`Hide all drawings for ${symbol}`}
            data-testid="hide-all-checkbox"
            className="h-3.5 w-3.5 accent-foreground"
          />
          <span>Hide all drawings</span>
        </span>
        {summary.hiddenCount > 0 && (
          <span className="font-mono text-[10px] text-muted">{summary.hiddenCount} hidden</span>
        )}
      </label>

      <div className="max-h-60 overflow-y-auto py-1">
        {drawings.length === 0 ? (
          <p className="px-3 py-4 text-center text-xs text-muted">
            No drawings saved for {symbol}.
          </p>
        ) : (
          drawings.map((drawing) => {
            const def = getToolDefinition(drawing.tool);
            const detail = formatDrawingRowDetail(drawing);
            const isSelected = drawing.id === selectedDrawingId;
            return (
              <div
                key={drawing.id}
                className={`flex items-center gap-2 px-2.5 py-1 text-xs transition-colors ${
                  isSelected ? "bg-surface-3" : "hover:bg-surface-2"
                }`}
              >
                <input
                  type="checkbox"
                  checked={!drawing.visible}
                  disabled={saving}
                  onChange={() => onToggleDrawingVisible(drawing.id, !drawing.visible)}
                  aria-label={`Hide ${def.label}`}
                  title={drawing.visible ? "Check to hide drawing" : "Uncheck to show drawing"}
                  className="h-3.5 w-3.5 shrink-0 accent-foreground"
                />
                <button
                  type="button"
                  onClick={() => onSelectDrawing(drawing.id)}
                  className={`flex min-w-0 flex-1 items-center gap-2 py-0.5 text-left ${
                    drawing.visible ? "text-foreground" : "text-muted line-through"
                  }`}
                >
                  <ToolIcon id={drawing.tool} className="h-3.5 w-3.5 shrink-0 text-subtle" />
                  <span className="truncate font-medium">{def.label}</span>
                  {detail && (
                    <span className="ml-auto truncate font-mono text-[10px] text-muted">
                      {detail}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => onDeleteDrawing(drawing.id)}
                  aria-label={`Delete ${def.label}`}
                  title="Delete drawing"
                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-xs text-muted hover:bg-down-soft hover:text-down-text"
                >
                  ×
                </button>
              </div>
            );
          })
        )}
      </div>

      <div className="border-t border-line px-3 py-2">
        {confirmingClear && drawings.length > 0 ? (
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-down-text">Remove {drawings.length} drawings?</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={saving}
                onClick={onCancelConfirmClear}
                className="rounded border border-line px-2 py-1 text-[11px] text-subtle hover:bg-surface-2 hover:text-foreground"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={onConfirmClearAll}
                data-testid="confirm-remove-all-drawings"
                className="rounded border border-down bg-down-soft px-2 py-1 text-[11px] font-medium text-down-text hover:bg-down hover:text-white disabled:opacity-50"
              >
                Confirm
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            disabled={drawings.length === 0 || saving}
            onClick={onRequestConfirmClear}
            data-testid="remove-all-drawings-button"
            className="flex w-full items-center justify-center gap-1.5 rounded border border-line px-2.5 py-1.5 text-xs text-down-text transition-colors hover:bg-down-soft disabled:cursor-not-allowed disabled:opacity-40"
          >
            Remove all drawings
          </button>
        )}
      </div>
    </div>
  );
}
