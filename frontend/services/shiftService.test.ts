import { beforeEach, describe, expect, it, vi } from 'vitest';

const { fromMock, rpcMock } = vi.hoisted(() => ({
  fromMock: vi.fn(),
  rpcMock: vi.fn(),
}));

vi.mock('@services/supabase/client', () => ({
  supabase: {
    from: fromMock,
    rpc: rpcMock,
  },
}));

const MISSING_RPC = {
  data: null,
  error: { code: 'PGRST202', message: 'Could not find the function public.replace_daily_shifts_month_for_app in the schema cache' },
};


import { shiftService } from './shiftService';

describe('shiftService', () => {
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
              p.upsert = vi.fn().mockReturnValue(p);
              p.delete = vi.fn().mockReturnValue(p);
              p.eq = vi.fn().mockReturnValue(p);
              p.gt = vi.fn().mockReturnValue(p);
              p.gte = vi.fn().mockReturnValue(p);
              p.lte = vi.fn().mockReturnValue(p);
              p.order = vi.fn().mockReturnValue(p);
              p.limit = vi.fn().mockReturnValue(p);
              p.range = vi.fn().mockReturnValue(p);
              p.single = vi.fn().mockResolvedValue(mockObj);
              return p;
    });
  });

  describe('getAll', () => {
    it('returns all shifts successfully', async () => {
      tableMocks.daily_shifts = { data: [{ id: 's1' }], error: null };
      const result = await shiftService.getAll();
      expect(result).toEqual([{ id: 's1' }]);
    });
  });

  describe('getByMonth', () => {
    it('returns shifts for the given month', async () => {
      tableMocks.daily_shifts = { data: [{ id: 's1' }], error: null };
      const result = await shiftService.getByMonth('2026-03', { employeeId: 'emp-1', appId: 'app-1' });
      expect(fromMock).toHaveBeenCalledWith('daily_shifts');
      expect(result).toEqual([{ id: 's1' }]);
    });

    it('pages past the 1000-row cap with a deterministic order (C1: a truncated read deleted unloaded rows on save)', async () => {
      const fullPage = Array.from({ length: 1000 }, (_, i) => ({ id: `s${i}` }));
      const builders: any[] = [];
      const pages = [{ data: fullPage, error: null }, { data: [{ id: 's1000' }], error: null }];
      fromMock.mockImplementation(() => {
        const result = pages.shift() ?? { data: [], error: null };
        const p: any = Promise.resolve(result);
        for (const method of ['select', 'eq', 'gte', 'lte', 'order', 'range']) p[method] = vi.fn().mockReturnValue(p);
        builders.push(p);
        return p;
      });

      const result = await shiftService.getByMonth('2026-03');

      expect(result).toHaveLength(1001);
      expect(builders).toHaveLength(2);
      expect(builders[0].order).toHaveBeenNthCalledWith(1, 'date', { ascending: false });
      expect(builders[0].order).toHaveBeenNthCalledWith(2, 'id', { ascending: true });
      expect(builders[0].range).toHaveBeenCalledWith(0, 999);
      expect(builders[1].range).toHaveBeenCalledWith(1000, 1999);
    });

    it('throws a ServiceError when a page fails', async () => {
      tableMocks.daily_shifts = { data: null, error: { message: 'boom' } };
      await expect(shiftService.getByMonth('2026-03')).rejects.toThrow('boom');
    });
  });

  describe('getMonthRaw', () => {
    it('returns raw month shifts', async () => {
      tableMocks.daily_shifts = { data: [{ employee_id: 'e1', app_id: 'a1', date: '2026-03-01', hours_worked: 8 }], error: null };
      const res = await shiftService.getMonthRaw(2026, 3);
      expect(res).toHaveLength(1);
    });
  });

  describe('upsert', () => {
    it('inserts a single shift', async () => {
      tableMocks.daily_shifts = { data: { id: 's1' }, error: null };
      const result = await shiftService.upsert('emp-1', '2026-03-01', 'app-1', 8);
      expect(result).toEqual({ id: 's1' });
    });
  });

  describe('bulkUpsert', () => {
    it('bulk upserts shifts', async () => {
      tableMocks.daily_shifts = { error: null };
      const res = await shiftService.bulkUpsert([{ employee_id: 'e1', app_id: 'a1', date: '2026-03-01', hours_worked: 8 }]);
      expect(res.saved).toBe(1);
      expect(res.failed).toHaveLength(0);
    });
  });

  describe('delete', () => {
    it('deletes shift', async () => {
      tableMocks.daily_shifts = { error: null };
      await shiftService.delete('s1');
      expect(fromMock).toHaveBeenCalledWith('daily_shifts');
    });
  });

  describe('deleteByMonthAndApp', () => {
    it('deletes shifts properly', async () => {
      tableMocks.daily_shifts = { error: null };
      await shiftService.deleteByMonthAndApp(2026, 3, 'app-1');
      expect(fromMock).toHaveBeenCalledWith('daily_shifts');
    });

    it('throws error if delete fails', async () => {
      tableMocks.daily_shifts = { error: new Error('db error') };
      await expect(shiftService.deleteByMonthAndApp(2026, 3, 'app-1')).rejects.toThrow('db error');
    });
  });

  describe('replaceMonthForApp', () => {
    const rows = [
      { employee_id: 'e1', app_id: 'app-1', date: '2026-03-01', hours_worked: 1, notes: undefined },
      { employee_id: 'e2', app_id: 'app-1', date: '2026-03-02', hours_worked: -1, notes: 'leave' },
    ];

    it('replaces the month in one atomic RPC call and issues no table writes', async () => {
      rpcMock.mockResolvedValue({ data: 2, error: null });

      const result = await shiftService.replaceMonthForApp(2026, 3, 'app-1', rows);

      expect(rpcMock).toHaveBeenCalledWith('replace_daily_shifts_month_for_app', {
        p_month_year: '2026-03',
        p_app_id: 'app-1',
        p_rows: [
          { employee_id: 'e1', date: '2026-03-01', hours_worked: 1, notes: null },
          { employee_id: 'e2', date: '2026-03-02', hours_worked: -1, notes: 'leave' },
        ],
      });
      expect(fromMock).not.toHaveBeenCalled();
      expect(result).toEqual({ saved: 2, atomic: true });
    });

    it('falls back to delete-then-upsert while the RPC is not deployed', async () => {
      rpcMock.mockResolvedValue(MISSING_RPC);
      tableMocks.daily_shifts = { error: null };

      const result = await shiftService.replaceMonthForApp(2026, 3, 'app-1', rows);

      const builders = fromMock.mock.results.map((r) => r.value);
      expect(builders).toHaveLength(2);
      expect(builders[0].delete).toHaveBeenCalled();
      expect(builders[0].eq).toHaveBeenCalledWith('app_id', 'app-1');
      expect(builders[1].upsert).toHaveBeenCalledWith(
        [
          { employee_id: 'e1', app_id: 'app-1', date: '2026-03-01', hours_worked: 1, notes: null },
          { employee_id: 'e2', app_id: 'app-1', date: '2026-03-02', hours_worked: -1, notes: 'leave' },
        ],
        { onConflict: 'employee_id,app_id,date' },
      );
      expect(result).toEqual({ saved: 2, atomic: false });
    });

    it('fallback with an empty grid only clears the month', async () => {
      rpcMock.mockResolvedValue({ data: null, error: { code: '42883', message: 'function does not exist' } });
      tableMocks.daily_shifts = { error: null };

      const result = await shiftService.replaceMonthForApp(2026, 3, 'app-1', []);

      expect(fromMock).toHaveBeenCalledTimes(1);
      expect(result).toEqual({ saved: 0, atomic: false });
    });

    it('surfaces any other RPC error without touching the table', async () => {
      rpcMock.mockResolvedValue({ data: null, error: { code: '23514', message: 'violates check constraint' } });

      await expect(shiftService.replaceMonthForApp(2026, 3, 'app-1', rows)).rejects.toThrow('violates check constraint');
      expect(fromMock).not.toHaveBeenCalled();
    });
  });

  describe('getTotalHoursByEmployee', () => {
    it('returns total hours', async () => {
      tableMocks.daily_shifts = { data: [{ hours_worked: 8 }, { hours_worked: 4 }], error: null };
      const res = await shiftService.getTotalHoursByEmployee('emp-1', '2026-03');
      expect(res).toBe(12);
    });
    
    it('returns 0 if no data', async () => {
      tableMocks.daily_shifts = { data: null, error: null };
      const res = await shiftService.getTotalHoursByEmployee('emp-1', '2026-03');
      expect(res).toBe(0);
    });
  });
});
