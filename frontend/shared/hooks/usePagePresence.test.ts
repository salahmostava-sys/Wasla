import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { usePagePresence } from './usePagePresence';

const realtime = vi.hoisted(() => ({ sync: () => {}, state: {} }));

vi.mock('@app/providers/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'viewer' } }),
}));

vi.mock('@services/supabase/client', () => {
  const channel = {
    on: (_event: string, _filter: object, sync: () => void) => {
      realtime.sync = sync;
      return channel;
    },
    subscribe: () => channel,
    presenceState: () => realtime.state,
    untrack: async () => {},
  };
  return {
    supabase: {
      channel: () => channel,
      getChannels: () => [],
      removeChannel: async () => {},
    },
  };
});

it('shows one account and only its latest editing indicator after repeated presence updates', () => {
  const { result } = renderHook(() => usePagePresence('employees'));
  const user = { userId: 'editor', name: 'Editor', color: '#dc2626' };
  const latest = { ...user, activeRowId: 'current-row', updatedAt: 2 };
  const stale = { ...user, activeRowId: 'previous-row', updatedAt: 1 };
  realtime.state = { editor: [latest, stale] };
  act(() => realtime.sync());

  expect(result.current.onlineUsers.map((entry) => entry.userId)).toEqual(['editor']);
  expect([...result.current.activeRows.keys()]).toEqual(['current-row']);

  realtime.state = { editor: [latest, { ...user, activeRowId: null, updatedAt: 3 }, stale] };
  act(() => realtime.sync());

  expect(result.current.onlineUsers).toHaveLength(1);
  expect(result.current.activeRows.size).toBe(0);
});
