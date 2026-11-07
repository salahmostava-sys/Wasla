import { useEffect, useRef } from 'react';
import { realtimeService, type RealtimeTableChange } from '@services/realtimeService';

type RealtimeSubscriptionOptions = {
  debounceMs?: number;
  shouldHandle?: (change: RealtimeTableChange) => boolean;
};

/** Low-volume tables that can safely invalidate the dashboard in realtime. */
export const REALTIME_TABLES_DASHBOARD = [
  'employees',
  'vehicles',
  'alerts',
  'apps',
  'app_targets',
] as const;

/**
 * Low-volume sources of `alerts_page_data_rpc` (the bell and the alerts page). Keep in
 * step with what that function reads: `app_targets` was listed here but feeds no alert,
 * so every target edit refetched the whole alerts read model for nothing.
 */
export const REALTIME_TABLES_ALERTS = [
  'employees',
  'vehicles',
  'alerts',
  'apps',
] as const;

/** Tables that can change the employee list or app labels shown inside it. */
export const REALTIME_TABLES_EMPLOYEES = [
  'employees',
  'apps',
] as const;

/** Subscribe to postgres_changes on the given tables; cleanup on unmount. */
export function useRealtimePostgresChanges(
  channelName: string,
  tables: readonly string[],
  onEvent: (change: RealtimeTableChange) => void,
  options: RealtimeSubscriptionOptions = {},
): void {
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  const timeoutRef = useRef<NodeJS.Timeout | null>(null);
  const latestChangeRef = useRef<RealtimeTableChange | null>(null);
  const tablesKey = tables.join('\0');
  const debounceMs = options.debounceMs ?? 2000;
  const shouldHandleRef = useRef(options.shouldHandle);
  shouldHandleRef.current = options.shouldHandle;

  useEffect(() => {
    if (!tablesKey) return;

    // Reconstruct the list from its stable value key so a parent rerender that
    // creates an equivalent array does not tear down and recreate the channel.
    const subscribedTables = tablesKey.split('\0');

    const debouncedEvent = (change: RealtimeTableChange) => {
      if (shouldHandleRef.current && !shouldHandleRef.current(change)) return;
      latestChangeRef.current = change;
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
      timeoutRef.current = setTimeout(() => {
        if (latestChangeRef.current) onEventRef.current(latestChangeRef.current);
      }, debounceMs);
    };

    const unsubscribe = realtimeService.subscribeToTables(channelName, subscribedTables, debouncedEvent);

    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
      unsubscribe();
    };
  }, [channelName, tablesKey, debounceMs]);
}
