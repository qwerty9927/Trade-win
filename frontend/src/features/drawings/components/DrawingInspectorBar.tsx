"use client";

import { useState } from "react";

import { PositionAccountFields } from "@/features/drawings/components/PositionAccountFields";
import type {
  ChartDrawing,
  DrawingLineStyle,
  DrawingToolId,
  UpdateDrawingPayload,
} from "@/features/drawings/types/drawing";
import type { PositionAccount } from "@/features/drawings/utils/positionMath";
import { getToolDefinition } from "@/features/drawings/utils/toolCatalog";

interface Props {
  readonly drawing: ChartDrawing;
  readonly isEditingLabel: boolean;
  readonly onSetEditingLabel: (editing: boolean) => void;
  readonly onUpdate: (id: string, payload: UpdateDrawingPayload) => Promise<ChartDrawing | null>;
  readonly onDelete: (id: string) => Promise<void>;
  readonly onClose: () => void;
  readonly positionAccount: PositionAccount;
  readonly onChangePositionAccount: (next: PositionAccount) => void;
}

const POSITION_TOOLS: ReadonlySet<DrawingToolId> = new Set(["long_position", "short_position"]);

const SWATCHES = ["#2962ff", "#0f9d84", "#d93a40", "#f2b53b", "#7b61ff", "#646c7c"] as const;
const WIDTHS = [1, 2, 3, 4, 6] as const;
const LINE_STYLES: readonly DrawingLineStyle[] = ["solid", "dashed", "dotted"];

/** Floating contextual style, lock, label, and delete bar for a selected drawing. */
export function DrawingInspectorBar({
  drawing,
  isEditingLabel,
  onSetEditingLabel,
  onUpdate,
  onDelete,
  onClose,
  positionAccount,
  onChangePositionAccount,
}: Props) {
  const [labelDraft, setLabelDraft] = useState(drawing.label ?? "");
  const def = getToolDefinition(drawing.tool);

  const commitLabel = () => {
    onSetEditingLabel(false);
    const trimmed = labelDraft.trim();
    if (trimmed === (drawing.label ?? "")) return;
    void onUpdate(
      drawing.id,
      trimmed ? { label: trimmed } : { clear_label: true },
    );
  };

  return (
    <div
      data-testid="drawing-inspector-bar"
      className="absolute left-1/2 top-2 z-30 flex -translate-x-1/2 flex-wrap items-center gap-1.5 rounded-lg border border-line bg-background/95 px-2.5 py-1.5 text-xs shadow-lg backdrop-blur-xs"
    >
      <span className="font-medium text-foreground">{def.label}</span>
      <span aria-hidden className="h-4 w-px bg-line" />

      {POSITION_TOOLS.has(drawing.tool) && (
        <>
          <PositionAccountFields account={positionAccount} onChange={onChangePositionAccount} />
          <span aria-hidden className="h-4 w-px bg-line" />
        </>
      )}

      <div className="flex items-center gap-1" role="group" aria-label="Stroke color">
        {SWATCHES.map((hex) => (
          <button
            key={hex}
            type="button"
            aria-label={`Color ${hex}`}
            onClick={() =>
              void onUpdate(drawing.id, {
                style: {
                  ...drawing.style,
                  color: hex,
                  fill_color: drawing.style.fill_color ? hex : null,
                },
              })
            }
            style={{ backgroundColor: hex }}
            className={`h-4 w-4 rounded-full border transition-transform ${
              drawing.style.color === hex
                ? "scale-110 border-foreground ring-1 ring-foreground"
                : "border-line"
            }`}
          />
        ))}
        <input
          type="color"
          aria-label="Custom stroke color"
          value={drawing.style.color}
          onChange={(event) =>
            void onUpdate(drawing.id, {
              style: {
                ...drawing.style,
                color: event.target.value,
                fill_color: drawing.style.fill_color ? event.target.value : null,
              },
            })
          }
          className="h-4 w-4 cursor-pointer rounded border-0 bg-transparent p-0"
        />
      </div>

      <span aria-hidden className="h-4 w-px bg-line" />

      <select
        aria-label="Stroke width"
        value={drawing.style.line_width}
        onChange={(event) =>
          void onUpdate(drawing.id, {
            style: { ...drawing.style, line_width: Number(event.target.value) },
          })
        }
        className="rounded border border-line bg-surface px-1.5 py-0.5 text-[11px] text-foreground outline-none"
      >
        {WIDTHS.map((w) => (
          <option key={w} value={w}>
            {w}px
          </option>
        ))}
      </select>

      <select
        aria-label="Line style"
        value={drawing.style.line_style}
        onChange={(event) =>
          void onUpdate(drawing.id, {
            style: {
              ...drawing.style,
              line_style: event.target.value as DrawingLineStyle,
            },
          })
        }
        className="rounded border border-line bg-surface px-1.5 py-0.5 text-[11px] text-foreground outline-none"
      >
        {LINE_STYLES.map((style) => (
          <option key={style} value={style}>
            {style}
          </option>
        ))}
      </select>

      {isEditingLabel ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            commitLabel();
          }}
          className="flex items-center gap-1"
        >
          <input
            type="text"
            autoFocus
            value={labelDraft}
            onChange={(event) => setLabelDraft(event.target.value)}
            onBlur={commitLabel}
            placeholder="Label text..."
            aria-label="Drawing label"
            className="w-36 rounded border border-line bg-surface px-2 py-0.5 text-xs text-foreground outline-none focus:border-foreground"
          />
        </form>
      ) : (
        <button
          type="button"
          onClick={() => {
            setLabelDraft(drawing.label ?? "");
            onSetEditingLabel(true);
          }}
          className="rounded px-1.5 py-0.5 text-[11px] text-subtle hover:bg-surface-2 hover:text-foreground"
        >
          {drawing.label ? `“${drawing.label.slice(0, 16)}”` : "+ Label"}
        </button>
      )}

      <span aria-hidden className="h-4 w-px bg-line" />

      <button
        type="button"
        aria-label={drawing.locked ? "Unlock drawing" : "Lock drawing"}
        aria-pressed={drawing.locked}
        onClick={() => void onUpdate(drawing.id, { locked: !drawing.locked })}
        className={`rounded px-1.5 py-0.5 text-[11px] ${
          drawing.locked
            ? "bg-foreground text-background"
            : "text-subtle hover:bg-surface-2 hover:text-foreground"
        }`}
      >
        {drawing.locked ? "Locked" : "Lock"}
      </button>

      <button
        type="button"
        aria-label={drawing.visible ? "Hide drawing" : "Show drawing"}
        onClick={() => void onUpdate(drawing.id, { visible: !drawing.visible })}
        className="rounded px-1.5 py-0.5 text-[11px] text-subtle hover:bg-surface-2 hover:text-foreground"
      >
        {drawing.visible ? "Hide" : "Show"}
      </button>

      <button
        type="button"
        aria-label="Delete drawing"
        onClick={() => {
          onClose();
          void onDelete(drawing.id);
        }}
        className="rounded px-1.5 py-0.5 text-[11px] text-down-text hover:bg-down-soft"
      >
        Delete
      </button>
    </div>
  );
}
