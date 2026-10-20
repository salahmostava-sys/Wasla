

export const SIDEBAR_SECTIONS_STORAGE_KEY = 'sidebar_nav_sections_open_v1';

export function loadSectionOpenState(): Record<string, boolean> | null {
  try {
    const raw = localStorage.getItem(SIDEBAR_SECTIONS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, boolean>;
    }
  } catch {
    /* ignore */
  }
  return null;
}

export function persistSectionOpenState(next: Record<string, boolean>) {
  try {
    localStorage.setItem(SIDEBAR_SECTIONS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
}

export type NavGroupForSections = { key: string; items: readonly { path: string }[] };

export function mergeNewGroupsSectionDefaults(
  prev: Record<string, boolean>,
  navGroups: readonly NavGroupForSections[],
  stored: Record<string, boolean> | null,
): Record<string, boolean> {
  const next = { ...prev };
  let changed = false;
  navGroups.forEach((g) => {
    if (next[g.key] === undefined) {
      next[g.key] = stored?.[g.key] ?? true;
      changed = true;
    }
  });
  return changed ? next : prev;
}

/**
 * Opens the group that contains the active route and leaves every other group alone.
 *
 * The previous version force-closed all non-active groups on each navigation and
 * persisted that, so a user who deliberately opened two sections lost the second one on
 * their next click. Open sections are user state; routing may only reveal where you
 * currently are, never fold away what you chose to open.
 *
 * Returns `prev` untouched — and writes nothing — when there is no active group or it is
 * already open, so moving between pages inside one section never hits localStorage.
 */
export function ensureSectionOpenForActiveRoute(
  prev: Record<string, boolean>,
  navGroups: readonly NavGroupForSections[],
  isActive: (path: string) => boolean,
): Record<string, boolean> {
  const activeGroup = navGroups.find((group) => group.items.some((item) => isActive(item.path)));
  if (!activeGroup || prev[activeGroup.key] === true) return prev;

  const next = { ...prev, [activeGroup.key]: true };
  persistSectionOpenState(next);
  return next;
}
