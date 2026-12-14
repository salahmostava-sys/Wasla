import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { usePagePresence } from './usePagePresence';

const realtime = vi.hoisted(() => ({ sync: vi.fn() as () => void, state: {},
  subscribed: vi.fn() as (status: string) => Promise<void>,
  track: vi.fn().mockResolvedValue('ok'),
  channels: [] as { topic: string }[],
  remove: vi.fn().mockResolvedValue('ok'), }));

vi.mock('@app/providers/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'viewer' } }),
}));

vi.mock('@services/supabase/client', () => {
  const channel = {
    on: (_event: string, _filter: object, sync: () => void) => {
      realtime.sync = sync;
      return channel;
    },
    subscribe: (callback: typeof realtime.subscribed) => {
      realtime.subscribed = callback;
      return channel;
    },
    track: realtime.track,
    presenceState: () => realtime.state,
    untrack: async () => {},
  };
  return {
    supabase: {
      channel: () => channel,
      getChannels: () => realtime.channels,
      removeChannel: realtime.remove,
    },
  };
});

it('replaces a stale channel and skips duplicate row updates', async () => {
  const previous = { topic: 'realtime:presence:employees' };
  realtime.channels = [{ topic: 'other' }, previous];
  const { result, unmount } = renderHook(() => usePagePresence('employees'));
  realtime.channels = [];
  await act(async () => { await Promise.resolve(); });
  expect(realtime.remove).toHaveBeenCalledWith(previous);
  await realtime.subscribed('SUBSCRIBED');
  expect(realtime.track).toHaveBeenCalledWith(expect.objectContaining({ userId: 'viewer', activeRowId: null }));
  await result.current.trackRow('row');
  await result.current.trackRow('row');
  expect(realtime.track).toHaveBeenCalledTimes(2);
  expect(realtime.track).toHaveBeenLastCalledWith(expect.objectContaining({ activeRowId: 'row' }));
  unmount();
  await realtime.subscribed('SUBSCRIBED');
  expect(realtime.track).toHaveBeenCalledTimes(2);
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
