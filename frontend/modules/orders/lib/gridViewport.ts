/** Never let the grid collapse below a usable strip, whatever the chrome above it takes. */
export const MIN_GRID_HEIGHT = 240;

/** Nearest ancestor that scrolls vertically (the page shell), or null when the window scrolls. */
export function findVerticalScroller(el: HTMLElement): HTMLElement | null {
  for (let node = el.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if (overflowY === 'auto' || overflowY === 'scroll') return node;
  }
  return null;
}

/**
 * Height that makes the grid's bottom edge land at the bottom of the visible
 * content area, so the page shell does not scroll as well. Uses the grid's offset
 * inside the scroller's content, so it does not change while the page scrolls.
 * Returns null when there is nothing sensible to measure (no layout).
 */
export function computeGridMaxHeight(el: HTMLElement): number | null {
  const scroller = findVerticalScroller(el);
  const rect = el.getBoundingClientRect();
  let available: number;
  if (scroller) {
    const scrollerRect = scroller.getBoundingClientRect();
    const bottomPad = Number.parseFloat(getComputedStyle(scroller).paddingBottom) || 0;
    const offsetInContent = rect.top - scrollerRect.top + scroller.scrollTop;
    available = scroller.clientHeight - offsetInContent - bottomPad;
  } else {
    available = window.innerHeight - (rect.top + window.scrollY);
  }
  if (!Number.isFinite(available) || available <= 0) return null;
  return Math.max(MIN_GRID_HEIGHT, Math.floor(available));
}
