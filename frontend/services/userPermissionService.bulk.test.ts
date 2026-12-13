import { beforeEach, describe, expect, it, vi } from 'vitest';

const { queue, calls, fromMock } = vi.hoisted(() => {
  const queueLocal: Array<{ data: unknown; error: unknown }> = [];
  const callsLocal: Array<{ method: string; args: unknown[] }> = [];
  return {
    queue: queueLocal,
    calls: callsLocal,
    fromMock: vi.fn(() => {
      const result = queueLocal.shift() ?? { data: [], error: null };
      const proxy: unknown = new Proxy(
        {},
        {
          get(_target, prop) {
            if (prop === 'then') return (resolve: (value: unknown) => unknown) => resolve(result);
            return (...args: unknown[]) => {
              callsLocal.push({ method: String(prop), args });
              return proxy;
            };
          },
        },
      );
      return proxy;
    }),
  };
});

vi.mock('@services/supabase/client', () => ({ supabase: { from: fromMock } }));

import { userPermissionService } from './userPermissionService';

const row = {
  user_id: 'u1', permission_key: 'orders', can_view: true, can_edit: true, can_delete: false, can_approve: false, can_pay: false,
};

describe('userPermissionService read and bulk-write paths', () => {
  beforeEach(() => {
    queue.length = 0;
    calls.length = 0;
    fromMock.mockClear();
  });

  it('getUserPermissions returns [] when there is no data and throws on error', async () => {
    queue.push({ data: null, error: null });
    await expect(userPermissionService.getUserPermissions('u1')).resolves.toEqual([]);

    queue.push({ data: null, error: { message: 'down' } });
    await expect(userPermissionService.getUserPermissions('u1')).rejects.toThrow();
  });

  it('getAllUserPermissions pages ordered by user then permission key', async () => {
    queue.push({ data: [row], error: null });

    await expect(userPermissionService.getAllUserPermissions()).resolves.toEqual([row]);
    expect(calls.filter((call) => call.method === 'order').map((call) => call.args[0])).toEqual(['user_id', 'permission_key']);
  });

  it('getAllUserPermissions wraps a failed page as a service error', async () => {
    queue.push({ data: null, error: { message: 'page failed' } });

    await expect(userPermissionService.getAllUserPermissions()).rejects.toThrow();
  });

  it('upsertPermissionsBulk skips the request for an empty list', async () => {
    await userPermissionService.upsertPermissionsBulk([]);

    expect(fromMock).not.toHaveBeenCalled();
  });

  it('upsertPermissionsBulk upserts on user_id + permission_key', async () => {
    queue.push({ data: null, error: null });

    await userPermissionService.upsertPermissionsBulk([row]);

    expect(calls.find((call) => call.method === 'upsert')?.args).toEqual([[row], { onConflict: 'user_id,permission_key' }]);
  });

  it('upsertPermissionsBulk throws when the write fails', async () => {
    queue.push({ data: null, error: { message: 'denied' } });

    await expect(userPermissionService.upsertPermissionsBulk([row])).rejects.toThrow();
  });
});
