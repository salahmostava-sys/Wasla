/**
 * usePagePresence — Real-time presence tracking per page.
 *
 * Shows who else is viewing the same page (like Google Sheets collaborators).
 * Uses Supabase Realtime Presence channels.
 *
 * Usage:
 *   const { onlineUsers, trackRow, activeRows } = usePagePresence('employees');
 *
 * - `onlineUsers`: list of users currently on this page
 * - `trackRow(rowId)`: call when user starts editing a row
 * - `activeRows`: map of rowId → user info (who's editing what)
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@services/supabase/client';
import { useAuth } from '@app/providers/AuthContext';
import type { RealtimeChannel } from '@supabase/supabase-js';

// The realtime connection can close while subscribing or removing a channel.
function ignoreDisconnect() {
  // Presence is best effort and cannot block the page.
}

export type PresenceUser = {
  userId: string;
  name: string;
  color: string;
  /** The row this user is currently editing (null = just viewing) */
  activeRowId: string | null;
  /** The current path the user is on (optional, for global presence) */
  currentPath?: string;
};

/** Stable avatar colors assigned per user index. */
const PRESENCE_COLORS = [
  '#1e40af', '#dc2626', '#1e9e5a', '#0284c7',
  '#ea580c', '#0891b2', '#c026d3', '#65a30d',
  '#d97706', '#4f46e5', '#be123c', '#059669',
];

function pickColor(userId: string): string {
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    hash = Math.trunc((hash << 5) - hash + (userId.codePointAt(i) ?? 0));
  }
  return PRESENCE_COLORS[Math.abs(hash) % PRESENCE_COLORS.length];
}

type PresenceTrackPayload = {
  updatedAt?: number;
  userId: string;
  name: string;
  color: string;
  activeRowId: string | null;
  currentPath?: string;
};

function collectPresenceState(
  state: Record<string, PresenceTrackPayload[]>,
  currentUserId: string,
): { users: PresenceUser[]; rows: Map<string, PresenceUser> } {
  const latestByUser = new Map<string, PresenceTrackPayload>();
  const rows = new Map<string, PresenceUser>();
  for (const presences of Object.values(state)) {
    for (const p of presences) {
      if (p.userId === currentUserId) continue;
      const previous = latestByUser.get(p.userId);
      if ((p.updatedAt ?? 0) >= (previous?.updatedAt ?? 0)) {
        latestByUser.set(p.userId, p);
      }
    }
  }
  const users = [...latestByUser.values()];
  for (const user of users) {
    if (user.activeRowId) rows.set(user.activeRowId, user);
  }
  return { users, rows };
}

export function usePagePresence(pageKey: string, currentPath?: string) {
  const { user } = useAuth();
  const [onlineUsers, setOnlineUsers] = useState<PresenceUser[]>([]);
  const [activeRows, setActiveRows] = useState<Map<string, PresenceUser>>(new Map());
  const channelRef = useRef<RealtimeChannel | null>(null);
  const currentRowRef = useRef<string | null>(null);
  const currentPathRef = useRef<string | undefined>(currentPath);

  // تحديث المسار الحالي باستمرار لتجنب الاعتماديات القديمة في subscribe
  useEffect(() => {
    currentPathRef.current = currentPath;
  }, [currentPath]);

  // تحديث الحالة عند تغير المسار (دون إعادة الاشتراك الكاملة)
  useEffect(() => {
    const channel = channelRef.current;
    if (channel && user?.id) {
      channel.track({
        updatedAt: Date.now(),
        userId: user.id,
        name: user.user_metadata?.name ?? user.email ?? 'مستخدم',
        color: pickColor(user.id),
        activeRowId: currentRowRef.current,
        currentPath: currentPath,
      }).catch(ignoreDisconnect);
    }
  }, [currentPath, user?.id, user?.user_metadata?.name, user?.email]);

  const userId = user?.id ?? null;
  const userDisplayName = user?.user_metadata?.name ?? user?.email ?? 'مستخدم';

  useEffect(() => {
    if (!userId) return undefined;
    let disposed = false;
    let activeChannel: RealtimeChannel | null = null;
    const channelName = `presence:${pageKey}`;

    const setup = async () => {
      const existing = supabase.getChannels().find(
        (c) => c.topic === `realtime:${channelName}` || c.topic === channelName,
      );
      if (existing) {
        await supabase.removeChannel(existing).catch(ignoreDisconnect);
      }
      if (disposed) return;

      const channel = supabase.channel(channelName, {
        config: { presence: { key: userId } },
      });
      activeChannel = channel;
      channelRef.current = channel;

      channel
        .on('presence', { event: 'sync' }, () => {
          if (disposed) return;
          const state = channel.presenceState<PresenceTrackPayload>();
          const { users, rows } = collectPresenceState(state, userId);
          setOnlineUsers(users);
          setActiveRows(rows);
        })
        .subscribe(async (status) => {
          if (disposed || status !== 'SUBSCRIBED') return;
          try {
            await channel.track({
              updatedAt: Date.now(),
              userId,
              name: userDisplayName,
              color: pickColor(userId),
              activeRowId: currentRowRef.current,
              currentPath: currentPathRef.current,
            });
          } catch {
            // Presence tracking is best-effort; transient socket closes must not reject unhandled.
          }
        });
    };

    setup().catch(ignoreDisconnect);

    return () => {
      disposed = true;
      const toClose = activeChannel ?? channelRef.current;
      channelRef.current = null;
      if (toClose) {
        toClose.untrack().catch(ignoreDisconnect);
        supabase.removeChannel(toClose).catch(ignoreDisconnect);
      }
    };
  }, [pageKey, userId, userDisplayName]);

  /** Call when user starts editing a specific row. Pass null to clear. */
  const trackRow = useCallback(
    async (rowId: string | null) => {
      if (!userId || !channelRef.current) return;
      if (currentRowRef.current === rowId) return;
      currentRowRef.current = rowId;
      try {
        await channelRef.current.track({
          updatedAt: Date.now(),
          userId,
          name: userDisplayName,
          color: pickColor(userId),
          activeRowId: rowId,
          currentPath: currentPathRef.current,
        });
      } catch {
        // Presence update is best-effort.
      }
    },
    [userId, userDisplayName],
  );

  return { onlineUsers, activeRows, trackRow };
}
