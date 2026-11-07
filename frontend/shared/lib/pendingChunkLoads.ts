/**
 * Counts code-split page chunks that a render is waiting on, so the top progress bar
 * can show while a lazy page downloads. Route loaders would report this through
 * `useNavigation()`, but the app has none, so navigation state never leaves `idle`.
 */
let pendingCount = 0;
const listeners = new Set<() => void>();

const notify = () => listeners.forEach((listener) => listener());

/**
 * `React.lazy` calls its factory while rendering, and notifying a subscribed component
 * then would update it mid-render of another one. The count changes in a microtask
 * instead — queued before the settle callbacks, so it can never go negative.
 */
export function trackChunkLoad<T>(load: Promise<T>): Promise<T> {
  queueMicrotask(() => {
    pendingCount += 1;
    notify();
  });
  const settle = () => {
    pendingCount -= 1;
    notify();
  };
  load.then(settle, settle);
  return load;
}

export function subscribePendingChunkLoads(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const getPendingChunkLoadCount = (): number => pendingCount;
