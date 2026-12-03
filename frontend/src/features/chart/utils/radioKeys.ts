const FORWARD_KEYS: ReadonlySet<string> = new Set(["ArrowRight", "ArrowDown"]);
const BACKWARD_KEYS: ReadonlySet<string> = new Set(["ArrowLeft", "ArrowUp"]);

/**
 * WAI-ARIA radio-group keyboard model: arrows move (and wrap), Home/End jump to the ends.
 * Returns the index to select, or `null` when the key is not one the group handles.
 */
export function nextRadioIndex(current: number, count: number, key: string): number | null {
  if (count <= 0) return null;
  if (FORWARD_KEYS.has(key)) return (current + 1) % count;
  if (BACKWARD_KEYS.has(key)) return (current - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}
