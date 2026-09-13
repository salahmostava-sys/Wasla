import { beforeEach, describe, expect, it, vi } from 'vitest';

const realtimeMocks = vi.hoisted(() => {
  type Handler = (payload: {
    table: string;
    eventType: string;
    new: Record<string, unknown>;
    old: Record<string, unknown>;
  }) => void;

  const handlers = new Map<string, Handler>();
  let subscribed = false;
  let deferRemoval = false;
  const pendingRemovals: Array<() => void> = [];

  const channel = {
    on: vi.fn((_type: string, filter: { table: string }, handler: Handler) => {
      if (subscribed) throw new Error('cannot add callbacks after subscribe()');
      handlers.set(filter.table, handler);
      return channel;
    }),
    subscribe: vi.fn(() => {
      subscribed = true;
      return channel;
    }),
  };

  return {
    channel,
    handlers,
    reset: () => {
      pendingRemovals.splice(0).forEach((complete) => complete());
      handlers.clear();
      subscribed = false;
      deferRemoval = false;
      channel.on.mockClear();
      channel.subscribe.mockClear();
    },
    holdRemoval: () => {
      deferRemoval = true;
    },
    finishRemovals: () => {
      deferRemoval = false;
      pendingRemovals.splice(0).forEach((complete) => complete());
    },
    supabase: {
      channel: vi.fn(() => channel),
      removeChannel: vi.fn(() => new Promise<'ok'>((resolve) => {
        const complete = () => {
          subscribed = false;
          resolve('ok');
        };
        if (deferRemoval) pendingRemovals.push(complete);
        else complete();
      })),
    },
  };
});

vi.mock('@services/supabase/client', () => ({
  supabase: realtimeMocks.supabase,
}));

import { realtimeService } from './realtimeService';

describe('realtimeService', () => {
  beforeEach(() => {
    realtimeMocks.reset();
    realtimeMocks.supabase.channel.mockClear();
    realtimeMocks.supabase.removeChannel.mockClear();
  });

  it('shares a named channel between concurrent subscribers', async () => {
    const firstListener = vi.fn();
    const secondListener = vi.fn();

    const unsubscribeFirst = realtimeService.subscribeToTables(
      'alerts-global-user-1',
      ['alerts', 'employees'],
      firstListener,
    );
    const unsubscribeSecond = realtimeService.subscribeToTables(
      'alerts-global-user-1',
      ['alerts', 'employees'],
      secondListener,
    );

    realtimeMocks.handlers.get('alerts')?.({
      table: 'alerts',
      eventType: 'INSERT',
      new: { id: 'alert-1' },
      old: {},
    });

    expect(realtimeMocks.supabase.channel).toHaveBeenCalledTimes(1);
    expect(realtimeMocks.channel.subscribe).toHaveBeenCalledTimes(1);
    expect(firstListener).toHaveBeenCalledOnce();
    expect(secondListener).toHaveBeenCalledOnce();

    unsubscribeFirst();
    expect(realtimeMocks.supabase.removeChannel).not.toHaveBeenCalled();

    unsubscribeSecond();
    expect(realtimeMocks.supabase.removeChannel).toHaveBeenCalledTimes(1);
    await Promise.resolve();
  });

  it('restarts safely when a subscriber mounts while removal is pending', async () => {
    const unsubscribeFirst = realtimeService.subscribeToTables(
      'alerts-global-user-2',
      ['alerts'],
      vi.fn(),
    );

    realtimeMocks.holdRemoval();
    unsubscribeFirst();

    const nextListener = vi.fn();
    const unsubscribeNext = realtimeService.subscribeToTables(
      'alerts-global-user-2',
      ['alerts'],
      nextListener,
    );

    expect(realtimeMocks.supabase.channel).toHaveBeenCalledTimes(1);
    realtimeMocks.finishRemovals();
    await vi.waitFor(() => expect(realtimeMocks.supabase.channel).toHaveBeenCalledTimes(2));

    realtimeMocks.handlers.get('alerts')?.({
      table: 'alerts',
      eventType: 'UPDATE',
      new: { id: 'alert-2' },
      old: { id: 'alert-2' },
    });
    expect(nextListener).toHaveBeenCalledOnce();

    unsubscribeNext();
    await Promise.resolve();
  });
});
