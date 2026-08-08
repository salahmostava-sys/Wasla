import { useSyncExternalStore } from 'react';

const SIDEBAR_COLLAPSED_STORAGE_KEY = 'sidebar_collapsed';
const SIDEBAR_COLLAPSED_EVENT = 'wasla:sidebar-collapsed-change';
let collapsedFallback = false;

function sidebarCollapsedSnapshot(): boolean {
  try {
    const storedPreference = globalThis.localStorage?.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY);
    return storedPreference === null || storedPreference === undefined
      ? collapsedFallback
      : storedPreference === 'true';
  } catch {
    return collapsedFallback;
  }
}

function subscribeToSidebarCollapsed(onStoreChange: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === SIDEBAR_COLLAPSED_STORAGE_KEY) onStoreChange();
  };
  globalThis.addEventListener('storage', onStorage);
  globalThis.addEventListener(SIDEBAR_COLLAPSED_EVENT, onStoreChange);
  return () => {
    globalThis.removeEventListener('storage', onStorage);
    globalThis.removeEventListener(SIDEBAR_COLLAPSED_EVENT, onStoreChange);
  };
}

export function setSidebarCollapsedPreference(collapsed: boolean): void {
  collapsedFallback = collapsed;
  try {
    globalThis.localStorage?.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, String(collapsed));
  } catch {
    // The in-memory preference still keeps the current session functional.
  }
  globalThis.dispatchEvent(new Event(SIDEBAR_COLLAPSED_EVENT));
}

export function useSidebarCollapsed(): boolean {
  return useSyncExternalStore(subscribeToSidebarCollapsed, sidebarCollapsedSnapshot, () => false);
}
