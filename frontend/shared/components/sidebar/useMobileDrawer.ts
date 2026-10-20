import { useEffect, type RefObject } from 'react';

/**
 * Tab order inside the drawer, as the browser would compute it, minus the elements that
 * are removed from it.
 *
 * Deliberately *not* filtered by visibility. `getClientRects()` and `offsetParent` are the
 * only ways to ask, and jsdom answers "invisible" for every element in the document, so a
 * visibility filter would empty this list under test while behaving differently in a real
 * browser. `focusFirstAvailable` below asks the question that actually matters — does this
 * element take focus — which needs no environment-specific guess.
 */
export const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

export function focusableWithin(panel: HTMLElement): HTMLElement[] {
  return [...panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)].filter(
    (element) => !element.hasAttribute('hidden') && element.getAttribute('aria-hidden') !== 'true',
  );
}

/**
 * Focuses the first candidate that will actually accept focus, and reports whether any did.
 *
 * The drawer's own markup contains one control that is `display:none` at mobile widths —
 * the desktop collapse toggle — and `focus()` on a hidden element is a silent no-op that
 * leaves focus on `<body>`. Trying each candidate in turn and checking `activeElement`
 * afterwards handles that without the component having to know which of its children the
 * current breakpoint hides.
 */
export function focusFirstAvailable(candidates: readonly HTMLElement[]): boolean {
  return candidates.some((candidate) => {
    candidate.focus();
    return document.activeElement === candidate;
  });
}

/**
 * The focus half of the drawer's modal contract, and the reason the panel may claim
 * `role="dialog"` / `aria-modal="true"` at all: on open focus moves into the drawer, Tab
 * and Shift+Tab cycle within it instead of reaching the page behind, and on close focus
 * returns to the control that opened it.
 *
 * Restoration prefers the header's menu button over whatever happened to be focused when
 * the drawer opened, because a pointer user may have opened it without ever focusing that
 * button — a click does not focus a `<button>` in every browser. The remembered element is
 * the fallback for the keyboard path and for the sidebar's own close control.
 *
 * Focus is only taken back if it is still inside the drawer; if something else has claimed
 * it in the meantime — a toast, a navigation — that wins.
 */
export function useMobileDrawerFocusTrap(
  isOpen: boolean,
  panelRef: RefObject<HTMLElement>,
  triggerRef: RefObject<HTMLButtonElement | null> | undefined,
) {
  useEffect(() => {
    const panel = panelRef.current;
    if (!isOpen || !panel) return;

    const previouslyFocused = document.activeElement as HTMLElement | null;
    // Read once here rather than in the cleanup: the header's menu button is mounted for
    // the whole life of the shell, so this is the same node either way, and the effect
    // reads its own captured value instead of a ref that could have moved on.
    const trigger = triggerRef?.current ?? null;
    if (!focusFirstAvailable(focusableWithin(panel))) panel.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;

      const candidates = focusableWithin(panel);
      const active = document.activeElement as HTMLElement | null;
      const index = active ? candidates.indexOf(active) : -1;
      // index === -1 covers focus having escaped the drawer entirely (or never entered),
      // in which case either direction has to be pulled back in.
      const leavingBackwards = event.shiftKey && index <= 0;
      const leavingForwards = !event.shiftKey && (index === -1 || index === candidates.length - 1);
      if (!leavingBackwards && !leavingForwards) return;

      event.preventDefault();
      const wrapOrder = leavingBackwards ? [...candidates].reverse() : candidates;
      if (!focusFirstAvailable(wrapOrder)) panel.focus();
    };

    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      if (!panel.contains(document.activeElement)) return;

      const restoreTarget = trigger?.isConnected ? trigger : previouslyFocused;
      if (restoreTarget?.isConnected) restoreTarget.focus();
    };
  }, [isOpen, panelRef, triggerRef]);
}

/**
 * The two things an open mobile drawer owes the page behind it: Escape dismisses it, and
 * that page holds still. Both are bound only while the drawer is open — Escape stays
 * available to dialogs, popovers and the global search the rest of the time.
 */
export function useMobileDrawerDismissal(isOpen: boolean, close: () => void) {
  useEffect(() => {
    if (!isOpen) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKeyDown);

    // Restoring the previous value (usually '') hands scrolling back to the stylesheet's
    // `body { overflow-y: scroll }` instead of pinning a literal here.
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen, close]);
}
