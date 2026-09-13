import { supabase } from '@services/supabase/client';

export type RealtimeTableChange = {
  table: string;
  eventType: string;
  new: Record<string, unknown>;
  old: Record<string, unknown>;
};

type RealtimeListener = (change: RealtimeTableChange) => void;
type SupabaseRealtimeChannel = ReturnType<typeof supabase.channel>;

type SharedRealtimeSubscription = {
  channelName: string;
  channel: SupabaseRealtimeChannel | null;
  tables: readonly string[];
  tablesKey: string;
  listeners: Set<RealtimeListener>;
  removing: boolean;
};

const sharedSubscriptions = new Map<string, SharedRealtimeSubscription>();

const startSharedChannel = (subscription: SharedRealtimeSubscription): void => {
  const channel = supabase.channel(subscription.channelName);
  subscription.channel = channel;
  subscription.removing = false;

  subscription.tables.forEach((table) => {
    channel.on('postgres_changes', { event: '*', schema: 'public', table }, (payload) => {
      const change: RealtimeTableChange = {
        table: payload.table,
        eventType: payload.eventType,
        new: payload.new,
        old: payload.old,
      };

      [...subscription.listeners].forEach((listener) => listener(change));
    });
  });

  channel.subscribe();
};

const removeSharedChannel = (subscription: SharedRealtimeSubscription): void => {
  if (subscription.removing || subscription.listeners.size > 0) return;
  const channel = subscription.channel;
  if (!channel) return;

  subscription.removing = true;
  void supabase.removeChannel(channel).then(
    () => {
      if (sharedSubscriptions.get(subscription.channelName) !== subscription) return;

      subscription.channel = null;
      if (subscription.listeners.size === 0) {
        sharedSubscriptions.delete(subscription.channelName);
        return;
      }

      startSharedChannel(subscription);
    },
    () => {
      // Removal failed, so keep the existing channel and its dispatchers usable.
      // A later subscriber can reuse it without adding callbacks after subscribe().
      subscription.removing = false;
    },
  );
};

export const realtimeService = {
  /**
   * Subscribe to Postgres changes on one or more tables.
   * Returns an unsubscribe function. Call it in useEffect cleanup.
   *
   * Uses Supabase Realtime WebSocket (not polling).
   * Tables should have REPLICA IDENTITY FULL for full row data.
   */
  subscribeToTables: (
    channelName: string,
    tables: readonly string[],
    onEvent: RealtimeListener,
  ) => {
    const tablesKey = tables.join('\0');
    let subscription = sharedSubscriptions.get(channelName);

    if (subscription && subscription.tablesKey !== tablesKey) {
      throw new Error(`Realtime channel "${channelName}" cannot subscribe to different table sets.`);
    }

    if (!subscription) {
      subscription = {
        channelName,
        channel: null,
        tables: [...tables],
        tablesKey,
        listeners: new Set(),
        removing: false,
      };
      sharedSubscriptions.set(channelName, subscription);

      try {
        startSharedChannel(subscription);
      } catch (error) {
        sharedSubscriptions.delete(channelName);
        throw error;
      }
    }

    subscription.listeners.add(onEvent);
    let active = true;

    return () => {
      if (!active) return;
      active = false;
      subscription.listeners.delete(onEvent);
      removeSharedChannel(subscription);
    };
  },
};
