type ScrollView = {
  /** Current horizontal scroll offset of the container. */
  readonly scrollLeft: number;
  /** Visible width of the container. */
  readonly width: number;
};

type ScrollItem = {
  /** Item start, measured from the container's content start. */
  readonly left: number;
  readonly width: number;
};

/**
 * The smallest `scrollLeft` change that shows `item` fully inside `view`; items wider
 * than the view align to their start. Returns the current offset when nothing needs to move.
 */
export function scrollLeftToReveal(view: ScrollView, item: ScrollItem): number {
  const itemRight = item.left + item.width;
  if (item.left < view.scrollLeft || item.width > view.width) return item.left;
  if (itemRight > view.scrollLeft + view.width) return itemRight - view.width;
  return view.scrollLeft;
}
