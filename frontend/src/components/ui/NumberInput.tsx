"use client";

import { useState } from "react";

type Props = {
  readonly id: string;
  readonly label: string;
  /** Current value; null shows an empty field. */
  readonly value: number | null;
  /** Called with the parsed number on blur or Enter; return false to reject it and revert. */
  readonly onCommit: (value: number) => boolean;
  readonly onFocus?: () => void;
  /** Called on every keystroke with the typed number, or null while the text isn't one. */
  readonly onDraftChange?: (value: number | null) => void;
  /** When given, emptying the field calls it instead of reverting (for optional values). */
  readonly onClear?: () => void;
  readonly widthClassName?: string;
  readonly placeholder?: string;
  /** When the field has no value, Tab fills in and commits this one; clearing a value keeps it empty. */
  readonly suggestion?: number | null;
};

/**
 * Compact labelled number field. Typing is free text; the value is committed on blur
 * or Enter, and anything that isn't a finite number (or that `onCommit` rejects) reverts.
 * A new `value` from the parent replaces the text, so live values keep the field current.
 */
export function NumberInput({
  id,
  label,
  value,
  onCommit,
  onFocus,
  onDraftChange,
  onClear,
  widthClassName = "w-16",
  placeholder,
  suggestion = null,
}: Props) {
  const [draft, setDraft] = useState(toText(value));
  const [shownValue, setShownValue] = useState(value);
  const [invalid, setInvalid] = useState(false);

  if (value !== shownValue) {
    setShownValue(value);
    setDraft(toText(value));
    setInvalid(false);
  }

  const commitDraft = () => {
    const trimmed = draft.trim();
    if (trimmed === "" && onClear) {
      onClear();
      return;
    }
    const parsed = Number(trimmed);
    const accepted = trimmed !== "" && Number.isFinite(parsed) && onCommit(parsed);
    if (!accepted) {
      setDraft(toText(value));
      setInvalid(false);
    }
  };

  return (
    <label htmlFor={id} className="flex items-center gap-1 whitespace-nowrap text-[11px] text-subtle">
      {label}
      <input
        id={id}
        inputMode="decimal"
        value={draft}
        placeholder={placeholder}
        aria-invalid={invalid}
        onFocus={onFocus}
        onChange={(event) => {
          const next = event.target.value;
          setDraft(next);
          setInvalid(next.trim() !== "" && !Number.isFinite(Number(next)));
          onDraftChange?.(parseDraft(next));
        }}
        onBlur={commitDraft}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
          const untouched = value === null && draft.trim() === "";
          if (event.key === "Tab" && !event.shiftKey && untouched && suggestion !== null) {
            setDraft(toText(suggestion));
            onCommit(suggestion);
          }
        }}
        className={`${widthClassName} rounded border bg-surface px-1.5 py-0.5 text-right font-mono text-xs text-foreground outline-none focus:border-foreground ${
          invalid ? "border-down-text" : "border-line"
        }`}
      />
    </label>
  );
}

function parseDraft(text: string): number | null {
  const parsed = Number(text.trim());
  return text.trim() !== "" && Number.isFinite(parsed) ? parsed : null;
}

function toText(value: number | null): string {
  return value === null ? "" : String(value);
}
