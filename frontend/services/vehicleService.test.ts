import { beforeEach, describe, expect, it, vi } from 'vitest';

const { fromMock, filterEmpsMock } = vi.hoisted(() => {
  const fromMockLocal = vi.fn();
  return {
    fromMock: fromMockLocal,
    filterEmpsMock: vi.fn((emps: any[]) => emps),
  };
});

vi.mock('@services/supabase/client', () => ({
  supabase: {
    from: fromMock,
  },
}));


vi.mock('@shared/lib/employeeVisibility', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@shared/lib/employeeVisibility')>();
  return {
    ...actual,
    filterOperationallyVisibleEmployees: filterEmpsMock,
  };
});

import { vehicleService, type VehiclePayload } from './vehicleService';

describe('vehicleService', () => {
  let tableMocks: Record<string, any>;

  beforeEach(() => {
    vi.clearAllMocks();
    tableMocks = {};
    fromMock.mockImplementation((table: string) => {
      const mockObj = tableMocks[table] ?? { data: null, error: null };
      const p: any = Promise.resolve(mockObj);
              p.select = vi.fn().mockReturnValue(p);
              p.insert = vi.fn().mockReturnValue(p);
              p.update = vi.fn().mockReturnValue(p);
              p.delete = vi.fn().mockReturnValue(p);
              p.eq = vi.fn().mockReturnValue(p);
              p.is = vi.fn().mockReturnValue(p);
              p.order = vi.fn().mockReturnValue(p);
              p.limit = vi.fn().mockReturnValue(p);
              p.range = vi.fn().mockReturnValue(p);
              p.single = vi.fn().mockResolvedValue(mockObj);
              return p;
    });
  });

  describe('getAll', () => {
    it('returns all vehicles successfully', async () => {
      tableMocks.vehicles = { data: [{ id: 'v1', plate_number: '123' }], error: null };
      const result = await vehicleService.getAll();
      expect(result).toEqual([{ id: 'v1', plate_number: '123' }]);
    });
    
    it('throws on database error', async () => {
      tableMocks.vehicles = { data: null, error: new Error('db error') };
      await expect(vehicleService.getAll()).rejects.toThrow('db error');
    });
  });

  describe('getAllWithCurrentRider', () => {
    it('combines vehicles and assignments', async () => {
      fromMock.mockImplementation((table: string) => {
        if (table === 'vehicles') {
           return {
             select: vi.fn().mockReturnThis(),
             order: vi.fn().mockReturnThis(),
             range: vi.fn().mockResolvedValue({ data: [{ id: 'v1' }], error: null }),
           };
        }
        const p: any = Promise.resolve({ data: [{ vehicle_id: 'v1', employees: { name: 'emp' } }], error: null });
                p.select = vi.fn().mockReturnValue(p);
                p.is = vi.fn().mockReturnValue(p);
                p.order = vi.fn().mockReturnValue(p);
                p.range = vi.fn().mockReturnValue(p);
                return p;
      });
      const res = await vehicleService.getAllWithCurrentRider();
      expect(res).toEqual([{ id: 'v1', current_rider: 'emp' }]);
    });
  });

  it.each([
    ['vehicles', vehicleService.getAllWithCurrentRider],
    ['vehicle_assignments', vehicleService.getAllWithCurrentRider],
    ['vehicle_assignments', vehicleService.getAssignments],
    ['vehicle_assignments', vehicleService.getActiveAssignments],
    ['employees', vehicleService.getActiveEmployees],
    ['vehicles', vehicleService.getForSelect],
  ] as const)('propagates %s read failures (case %#)', async (table, read) => {
    tableMocks[table] = { error: new Error('page unavailable') };
    await expect(read()).rejects.toThrow('page unavailable');
  });

  describe('getById', () => {
    it('returns a single vehicle', async () => {
      tableMocks.vehicles = { data: { id: 'v1' }, error: null };
      const res = await vehicleService.getById('v1');
      expect(res).toEqual({ id: 'v1' });
    });
  });

  describe('create', () => {
    it('creates vehicle', async () => {
      tableMocks.vehicles = { data: { id: 'v1' }, error: null };
      const res = await vehicleService.create({ plate_number: '123' } as VehiclePayload);
      expect(res).toEqual({ id: 'v1' });
    });
  });

  describe('update', () => {
    it('updates vehicle', async () => {
      tableMocks.vehicles = { data: { id: 'v1' }, error: null };
      const res = await vehicleService.update('v1', { plate_number: '123' });
      expect(res).toEqual({ id: 'v1' });
    });
  });

  describe('delete', () => {
    it('deletes vehicle', async () => {
      tableMocks.vehicles = { error: null };
      await vehicleService.delete('v1');
      expect(fromMock).toHaveBeenCalledWith('vehicles');
    });
  });

  describe('getAssignments', () => {
    it('returns assignments for vehicle', async () => {
      tableMocks.vehicle_assignments = { data: [{ id: 'a1' }], error: null };
      const res = await vehicleService.getAssignments();
      expect(res).toHaveLength(1);
    });
  });

  describe('getActiveCount', () => {
    it('returns active count', async () => {
      fromMock.mockImplementation(() => {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockResolvedValue({ count: 5, error: null }),
        };
      });
      const res = await vehicleService.getActiveCount();
      expect(res).toBe(5);
    });
  });

  describe('getAssignmentsWithRelations', () => {
    it('returns assignments with relations', async () => {
      fromMock.mockImplementation(() => {
        return {
          select: vi.fn().mockReturnThis(),
          order: vi.fn().mockReturnThis(),
          limit: vi.fn().mockReturnThis(),
          lte: vi.fn().mockReturnThis(),
          or: vi.fn().mockReturnThis(),
          range: vi.fn().mockResolvedValue({ data: [{ id: 'a1' }], error: null }),
        };
      });
      const res = await vehicleService.getAssignmentsWithRelations('2026-03');
      expect(res).toHaveLength(1);
    });
  });

  it('P11 retrieves rental history beyond the first page', async () => {
    const range = vi.fn()
      .mockResolvedValueOnce({ data: Array.from({ length: 1000 }, (_, i) => ({ id: `r-${i}` })), error: null })
      .mockResolvedValueOnce({ data: [{ id: 'r-1000' }], error: null });
    fromMock.mockReturnValue({
      select: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), range,
    });
    const result = await vehicleService.getRentalAssignmentsWithRelations();
    expect(result).toHaveLength(1001);
    expect(result.at(-1)?.id).toBe('r-1000');
    expect(range).toHaveBeenCalledTimes(2);
  });

  describe('getActiveAssignments', () => {
    it('returns active assignments', async () => {
      fromMock.mockImplementation(() => ({
        select: vi.fn().mockReturnThis(),
        is: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        range: vi.fn().mockResolvedValue({ data: [{ vehicle_id: 'v1' }], error: null }),
      }));
      const res = await vehicleService.getActiveAssignments();
      expect(res).toHaveLength(1);
    });
  });

  describe('getActiveEmployees', () => {
    it('returns active employees', async () => {
      fromMock.mockImplementation(() => ({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        range: vi.fn().mockResolvedValue({ data: [{ id: 'e1' }], error: null }),
      }));
      const res = await vehicleService.getActiveEmployees();
      expect(res).toHaveLength(1);
    });
  });

  describe('createAssignment', () => {
    it('creates assignment', async () => {
      tableMocks.vehicle_assignments = { data: { id: 'a1' }, error: null };
      const res = await vehicleService.createAssignment({ vehicle_id: 'v1', employee_id: 'e1', start_date: '2026-03-01' });
      expect(res).toEqual({ id: 'a1' });
    });
  });

  describe('updateAssignment', () => {
    it('updates assignment', async () => {
      tableMocks.vehicle_assignments = { data: { id: 'a1' }, error: null };
      const res = await vehicleService.updateAssignment('a1', { end_date: '2026-03-02' });
      expect(res).toEqual({ id: 'a1' });
    });
  });

  describe('closeActiveAssignment', () => {
    it('closes assignment', async () => {
      fromMock.mockImplementation(() => {
        return {
          update: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          is: vi.fn().mockResolvedValue({ error: null }),
        };
      });
      await vehicleService.closeActiveAssignment('v1', '2026-03-02');
      expect(fromMock).toHaveBeenCalledWith('vehicle_assignments');
    });
  });

  describe('getForSelect', () => {
    it('returns for select', async () => {
      fromMock.mockImplementation(() => {
        return {
          select: vi.fn().mockReturnThis(),
          order: vi.fn().mockReturnThis(),
          range: vi.fn().mockResolvedValue({ data: [{ id: 'v1' }], error: null }),
        };
      });
      const res = await vehicleService.getForSelect();
      expect(res).toHaveLength(1);
    });
  });
});

type RecordedCall = [method: string, args: unknown[]];

/** Postgrest stand-in that serves `rows` one `.range()` slice at a time and records calls. */
function pagedTable(rows: unknown[], calls: RecordedCall[] = []) {
  let page: unknown[] = rows;
  const builder: Record<string, unknown> = new Proxy({}, {
    get(_target, prop) {
      if (prop === 'then') {
        return (onFulfilled: (value: unknown) => unknown, onRejected?: (reason: unknown) => unknown) =>
          Promise.resolve({ data: page, error: null }).then(onFulfilled, onRejected);
      }
      return (...args: unknown[]) => {
        calls.push([String(prop), args]);
        if (prop === 'range') page = rows.slice(args[0] as number, (args[1] as number) + 1);
        return builder;
      };
    },
  });
  return builder;
}

const callsTo = (calls: RecordedCall[], method: string) =>
  calls.filter(([name]) => name === method).map(([, args]) => args);

describe('vehicleService.getAssignmentsWithRelations without a month', () => {
  it('returns every assignment newest-first instead of cutting at 1000', async () => {
    const calls: RecordedCall[] = [];
    const rows = Array.from({ length: 1001 }, (_, index) => ({ id: `a${index}` }));
    fromMock.mockImplementation(() => pagedTable(rows, calls));

    await expect(vehicleService.getAssignmentsWithRelations()).resolves.toHaveLength(1001);

    expect(callsTo(calls, 'order').slice(0, 2)).toEqual([
      ['created_at', { ascending: false }],
      ['id', { ascending: false }],
    ]);
    expect(callsTo(calls, 'limit')).toEqual([]);
    expect(callsTo(calls, 'range')).toEqual([[0, 999], [1000, 1999]]);
  });

  it('still honours an explicit limit', async () => {
    const calls: RecordedCall[] = [];
    fromMock.mockImplementation(() => pagedTable([{ id: 'a1' }], calls));

    await vehicleService.getAssignmentsWithRelations(undefined, 50);

    expect(callsTo(calls, 'limit')).toEqual([[50]]);
    expect(callsTo(calls, 'range')).toEqual([]);
  });
});
