import { beforeEach, describe, expect, it, vi } from 'vitest';

type Result = { data: unknown; error: unknown };
type Call = { table: string; method: string; args: unknown[] };

const { calls, queue, fromMock } = vi.hoisted(() => {
  const callsLocal: Array<{ table: string; method: string; args: unknown[] }> = [];
  const queueLocal: Array<{ data: unknown; error: unknown }> = [];
  return {
    calls: callsLocal,
    queue: queueLocal,
    fromMock: vi.fn((table: string) => {
      const result = queueLocal.shift() ?? { data: [], error: null };
      const proxy: unknown = new Proxy(
        {},
        {
          get(_target, prop) {
            if (prop === 'then') return (resolve: (value: unknown) => unknown) => resolve(result);
            return (...args: unknown[]) => {
              callsLocal.push({ table, method: String(prop), args });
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

import { employeeTierService } from './employeeTierService';

const ok = (data: unknown): Result => ({ data, error: null });
const fail = (message: string): Result => ({ data: null, error: { message } });
const methodsOf = (method: string): Call[] => calls.filter((call) => call.method === method);
const ids = (count: number) => Array.from({ length: count }, (_, i) => `id-${i}`);

describe('employeeTierService batch and error paths', () => {
  beforeEach(() => {
    calls.length = 0;
    queue.length = 0;
    fromMock.mockClear();
  });

  it('getEmployees pages through employees ordered by name then id', async () => {
    queue.push(ok([{ id: 'e1', name: 'A' }]));

    const result = await employeeTierService.getEmployees();

    expect(result).toEqual([{ id: 'e1', name: 'A' }]);
    expect(methodsOf('order').map((call) => call.args[0])).toEqual(['name', 'id']);
  });

  it('getTiers and getEmployees surface a failed page as a service error', async () => {
    queue.push(fail('tiers down'));
    await expect(employeeTierService.getTiers()).rejects.toThrow();

    queue.push(fail('employees down'));
    await expect(employeeTierService.getEmployees()).rejects.toThrow();
  });

  it('getActiveApps returns only active apps and an empty list for no data', async () => {
    queue.push(ok(null));

    const result = await employeeTierService.getActiveApps();

    expect(result).toEqual([]);
    expect(methodsOf('eq')[0].args).toEqual(['is_active', true]);
  });

  it('getActiveApps throws when the query fails', async () => {
    queue.push(fail('apps down'));
    await expect(employeeTierService.getActiveApps()).rejects.toThrow();
  });

  it('updateTier, createTier and deleteTier throw when the write fails', async () => {
    queue.push(fail('update failed'));
    await expect(employeeTierService.updateTier('t1', {})).rejects.toThrow();
    queue.push(fail('create failed'));
    await expect(employeeTierService.createTier({})).rejects.toThrow();
    queue.push(fail('delete failed'));
    await expect(employeeTierService.deleteTier('t1')).rejects.toThrow();
  });

  it('updateTiers and deleteTiers do nothing for an empty id list', async () => {
    await employeeTierService.updateTiers([], { a: 1 });
    await employeeTierService.deleteTiers([]);

    expect(fromMock).not.toHaveBeenCalled();
  });

  it('updateTiers splits 450 ids into chunks of 200, 200 and 50', async () => {
    await employeeTierService.updateTiers(ids(450), { package_type: 'x' });

    expect(methodsOf('in').map((call) => (call.args[1] as string[]).length)).toEqual([200, 200, 50]);
  });

  it('updateTiers stops at the first failing chunk', async () => {
    queue.push(ok(null), fail('chunk 2 failed'));

    await expect(employeeTierService.updateTiers(ids(450), {})).rejects.toThrow();

    expect(methodsOf('in')).toHaveLength(2);
  });

  it('deleteTiers deletes by id list and throws on failure', async () => {
    await employeeTierService.deleteTiers(['a', 'b']);
    expect(methodsOf('in')[0].args).toEqual(['id', ['a', 'b']]);

    queue.push(fail('delete failed'));
    await expect(employeeTierService.deleteTiers(['a'])).rejects.toThrow();
  });

  it('getActiveAssignmentWithVehicleByEmployee returns open assignments only', async () => {
    queue.push(ok([{ vehicle_id: 'v1' }]));

    const result = await employeeTierService.getActiveAssignmentWithVehicleByEmployee('emp-1');

    expect(result).toEqual([{ vehicle_id: 'v1' }]);
    expect(methodsOf('is')[0].args).toEqual(['end_date', null]);
    expect(methodsOf('limit')[0].args).toEqual([1]);
  });

  it('getActiveAssignmentWithVehicleByEmployee returns [] for no data and throws on error', async () => {
    queue.push(ok(null));
    await expect(employeeTierService.getActiveAssignmentWithVehicleByEmployee('emp-1')).resolves.toEqual([]);

    queue.push(fail('assignments down'));
    await expect(employeeTierService.getActiveAssignmentWithVehicleByEmployee('emp-1')).rejects.toThrow();
  });

  it('getActiveAssignmentsWithVehicleByEmployees short-circuits on an empty list', async () => {
    await expect(employeeTierService.getActiveAssignmentsWithVehicleByEmployees([])).resolves.toEqual([]);
    expect(fromMock).not.toHaveBeenCalled();
  });

  it('getActiveAssignmentsWithVehicleByEmployees merges chunked results', async () => {
    queue.push(ok([{ employee_id: 'a', vehicle_id: 'v1', vehicles: null }]), ok([{ employee_id: 'b', vehicle_id: 'v2', vehicles: null }]), ok(null));

    const result = await employeeTierService.getActiveAssignmentsWithVehicleByEmployees(ids(450));

    expect(result.map((row) => row.employee_id)).toEqual(['a', 'b']);
    expect(methodsOf('in')).toHaveLength(3);
    expect(methodsOf('is').map((call) => call.args[0])).toEqual(['end_date', 'returned_at', 'end_date', 'returned_at', 'end_date', 'returned_at']);
  });

  it('getActiveAssignmentsWithVehicleByEmployees throws when a chunk fails', async () => {
    queue.push(fail('chunk failed'));

    await expect(employeeTierService.getActiveAssignmentsWithVehicleByEmployees(['a'])).rejects.toThrow();
  });
});
