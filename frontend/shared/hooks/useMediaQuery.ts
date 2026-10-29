import { useCallback, useSyncExternalStore } from 'react';

/** Tailwind's default `md` breakpoint, for code that must branch where `md:` classes do. */
export const MD_BREAKPOINT_QUERY = '(min-width: 768px)';

/**
 * Tracks a CSS media query. Use it to mount only the layout that is showing instead of
 * rendering every variant and hiding the rest with `hidden md:block`, which pays the full
 * render cost of each one. `fallback` is returned where `matchMedia` does not exist
 * (jsdom, old embedded browsers).
 */
export function useMediaQuery(query: string, fallback = false): boolean {
  const subscribe = useCallback((onStoreChange: () => void) => {
    const list = globalThis.matchMedia?.(query);
    if (!list) {
      return () => {
        // No media query list was created, so there is no listener to remove.
      };
    }
    list.addEventListener('change', onStoreChange);
    return () => list.removeEventListener('change', onStoreChange);
  }, [query]);

  const snapshot = () => globalThis.matchMedia?.(query).matches ?? fallback;

  return useSyncExternalStore(subscribe, snapshot, () => fallback);
}
