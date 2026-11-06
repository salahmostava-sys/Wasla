import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryBuilder, type MockQueryResult } from '@shared/test/mocks/supabaseClientMock';

const { tableResults, fromMock, salaryPreviewMock, rpcMock } = vi.hoisted(() => {
  const tableResultsLocal: Record<string, MockQueryResult> = {};
  return {
    tableResults: tableResultsLocal,
    fromMock: vi.fn((table: string) =>
      createQueryBuilder(tableResultsLocal[table] ?? { data: null, error: null }),
    ),
    salaryPreviewMock: vi.fn(),
    rpcMock: vi.fn(),
  };
});

vi.mock('@services/supabase/client', () => ({
  supabase: { from: fromMock, rpc: rpcMock },
}));

vi.mock('@services/salaryService', () => ({
  salaryService: { getSalaryPreviewForMonth: salaryPreviewMock },
}));


import { financeService } from './financeService';

// Helper to reset the shared tableResults object between tests
function clearTableResults() {
  for (const k of Object.keys(tableResults)) {
    delete tableResults[k];
  }
}

describe('financeService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearTableResults();
    fromMock.mockImplementation((table: string) =>
      createQueryBuilder(tableResults[table] ?? { data: null, error: null }),
    );
    salaryPreviewMock.mockResolvedValue([]);
  });

  it('returns the database carry-over count and propagates RPC failures', async () => {
    rpcMock.mockResolvedValueOnce({ data: 2, error: null })
      .mockResolvedValueOnce({ data: null, error: new Error('atomic insert failed') });
    expect(await financeService.carryOverExpenses('2026-12', 'December 2026')).toBe(2);
    expect(rpcMock).toHaveBeenCalledWith('carry_over_finance_expenses', { p_source_month: '2026-12', p_month_label: 'December 2026' });
    await expect(financeService.carryOverExpenses('2026-12', 'December 2026')).rejects.toThrow('atomic insert failed');
  });

  // ── getByMonth ────────────────────────────────────────────────────────────
  describe('getByMonth', () => {
    it('returns transactions sorted by date desc', async () => {
      tableResults.finance_transactions = {
        data: [
          { id: '1', type: 'revenue', amount: 5000, month_year: '2026-04', date: '2026-04-15' },
          { id: '2', type: 'expense', amount: 3000, month_year: '2026-04', date: '2026-04-10' },
        ],
        error: null,
      };
      const result = await financeService.getByMonth('2026-04');
      expect(result).toHaveLength(2);
      expect(fromMock).toHaveBeenCalledWith('finance_transactions');
    });

    it('returns empty array when data is null', async () => {
      tableResults.finance_transactions = { data: null, error: null };
      expect(await financeService.getByMonth('2026-04')).toEqual([]);
    });

    it('throws on error', async () => {
      tableResults.finance_transactions = { data: null, error: new Error('DB error') };
      await expect(financeService.getByMonth('2026-04')).rejects.toThrow('DB error');
    });
  });

  // ── getMonthlySummary ─────────────────────────────────────────────────────
  describe('getMonthlySummary', () => {
    it('calculates revenue, expenses, and balance', async () => {
      tableResults.finance_transactions = {
        data: [
          { id: '1', type: 'revenue', amount: 10000, month_year: '2026-04' },
          { id: '2', type: 'expense', amount: 6000, month_year: '2026-04' },
          { id: '3', type: 'expense', amount: 2000, month_year: '2026-04' },
        ],
        error: null,
      };
      const summary = await financeService.getMonthlySummary('2026-04');
      expect(summary.revenue).toBe(10000);
      expect(summary.expenses).toBe(8000);
      expect(summary.balance).toBe(2000);
      expect(summary.transactions).toHaveLength(3);
    });

    it('returns zeroes when no transactions exist', async () => {
      tableResults.finance_transactions = { data: [], error: null };
      const summary = await financeService.getMonthlySummary('2026-04');
      expect(summary.revenue).toBe(0);
      expect(summary.expenses).toBe(0);
      expect(summary.balance).toBe(0);
    });

    it('handles negative balance (expenses > revenue)', async () => {
      tableResults.finance_transactions = {
        data: [
          { id: '1', type: 'revenue', amount: 1000, month_year: '2026-04' },
          { id: '2', type: 'expense', amount: 4000, month_year: '2026-04' },
        ],
        error: null,
      };
      const summary = await financeService.getMonthlySummary('2026-04');
      expect(summary.balance).toBe(-3000);
    });

    it('throws when getByMonth fails', async () => {
      tableResults.finance_transactions = { data: null, error: new Error('conn lost') };
      await expect(financeService.getMonthlySummary('2026-04')).rejects.toThrow('conn lost');
    });
  });

  // ── create ────────────────────────────────────────────────────────────────
  describe('create', () => {
    it('inserts a transaction and returns it', async () => {
      tableResults.finance_transactions = {
        data: { id: 'new-1', type: 'revenue', amount: 500, month_year: '2026-04' },
        error: null,
      };
      const result = await financeService.create({
        type: 'revenue',
        category: 'توصيل',
        amount: 500,
        month_year: '2026-04',
        date: '2026-04-20',
      });
      expect(result).toBeDefined();
      expect(fromMock).toHaveBeenCalledWith('finance_transactions');
    });

    it('inserts is_auto=false for manual transactions', async () => {
      tableResults.finance_transactions = {
        data: { id: 'new-2', is_auto: false },
        error: null,
      };
      const result = await financeService.create({
        type: 'expense',
        category: 'وقود',
        amount: 200,
        month_year: '2026-04',
        date: '2026-04-10',
      });
      expect(result).toBeDefined();
    });

    it('throws on insert error', async () => {
      tableResults.finance_transactions = { data: null, error: new Error('constraint violation') };
      await expect(
        financeService.create({ type: 'expense', category: 'وقود', amount: 200, month_year: '2026-04', date: '2026-04-10' }),
      ).rejects.toThrow('constraint violation');
    });
  });

  // ── update ────────────────────────────────────────────────────────────────
  describe('update', () => {
    it('resolves without error on success', async () => {
      tableResults.finance_transactions = { data: null, error: null };
      await expect(financeService.update('tx-1', { amount: 9000 })).resolves.toBeUndefined();
    });

    it('throws on update error', async () => {
      tableResults.finance_transactions = { data: null, error: new Error('locked row') };
      await expect(financeService.update('tx-1', { amount: 0 })).rejects.toThrow('locked row');
    });
  });

  // ── delete ────────────────────────────────────────────────────────────────
  describe('delete', () => {
    it('resolves without error on success', async () => {
      tableResults.finance_transactions = { data: null, error: null };
      await expect(financeService.delete('tx-1')).resolves.toBeUndefined();
    });

    it('throws on error', async () => {
      tableResults.finance_transactions = { data: null, error: new Error('access denied') };
      await expect(financeService.delete('tx-1')).rejects.toThrow('access denied');
    });
  });

  describe('getPlatformStats', () => {
    it('preserves platform orders, salaries, total salaries, and revenue matching', async () => {
      tableResults.daily_orders = {
        data: [
          { app_id: 'app-a', orders_count: 4, apps: { name: 'Fast App' } },
          { app_id: 'app-a', orders_count: 2, apps: { name: 'Fast App' } },
          { app_id: 'app-b', orders_count: 3, apps: { name: 'Slow App' } },
        ],
        error: null,
      };
      tableResults.finance_transactions = {
        data: [
          { description: 'Fast App revenue', amount: 100 },
          { description: 'slow app revenue', amount: 60 },
        ],
        error: null,
      };
      salaryPreviewMock.mockResolvedValue([
        { net_salary: 70, platform_breakdown: [{ app_name: 'Fast App', earnings: 40 }] },
        { net_salary: 30, platform_breakdown: [{ app_name: 'Slow App', earnings: 20 }] },
      ]);

      await expect(financeService.getPlatformStats('2026-04')).resolves.toEqual({
        platforms: [
          { appId: 'app-a', name: 'Fast App', orders: 6, salary: 40, revenue: 100 },
          { appId: 'app-b', name: 'Slow App', orders: 3, salary: 20, revenue: 60 },
        ],
        totalSalaries: 100,
      });
      expect(salaryPreviewMock).toHaveBeenCalledWith('2026-04');
    });

    it('processes every daily_orders page beyond the Supabase row limit', async () => {
      const firstPage = Array.from({ length: 1000 }, () => ({
        app_id: 'app-a', orders_count: 1, apps: { name: 'Fast App' },
      }));
      const secondPage = [{ app_id: 'app-a', orders_count: 2, apps: { name: 'Fast App' } }];
      let page = 0;
      fromMock.mockImplementation((table: string) => {
        if (table === 'daily_orders') {
          return createQueryBuilder({ data: page++ === 0 ? firstPage : secondPage, error: null });
        }
        return createQueryBuilder(tableResults[table] ?? { data: [], error: null });
      });
      tableResults.finance_transactions = { data: [], error: null };

      const stats = await financeService.getPlatformStats('2026-04');

      expect(stats.platforms[0]).toMatchObject({ appId: 'app-a', orders: 1002 });
      expect(page).toBe(2);
    });

    it('propagates daily order failures through the service error convention', async () => {
      tableResults.daily_orders = { data: null, error: new Error('daily orders unavailable') };

      await expect(financeService.getPlatformStats('2026-04')).rejects.toThrow('daily orders unavailable');
    });

    it('propagates finance revenue failures through the service error convention', async () => {
      tableResults.daily_orders = {
        data: [{ app_id: 'app-a', orders_count: 1, apps: { name: 'Fast App' } }],
        error: null,
      };
      tableResults.finance_transactions = { data: null, error: new Error('revenue unavailable') };

      await expect(financeService.getPlatformStats('2026-04')).rejects.toThrow('revenue unavailable');
    });
  });
});

type RecordedCall = [method: string, args: unknown[]];

/**
 * Postgrest stand-in that serves `rows` through `.range()` the way the Data API
 * does (one slice per page) and records every chained call into `calls`.
 */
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

const idRows = (count: number, extra: Record<string, unknown> = {}) =>
  Array.from({ length: count }, (_, index) => ({ id: `row-${index}`, ...extra }));

const callsTo = (calls: RecordedCall[], method: string) =>
  calls.filter(([name]) => name === method).map(([, args]) => args);

describe('financeService.getPlatformStats reads', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearTableResults();
  });

  it('starts the revenue read while the salary preview is still loading', async () => {
    let releasePreview!: () => void;
    salaryPreviewMock.mockImplementation(() => new Promise((resolve) => { releasePreview = () => resolve([]); }));
    fromMock.mockImplementation(() => pagedTable([]));

    const pending = financeService.getPlatformStats('2026-04');
    await vi.waitFor(() => {
      expect(fromMock).toHaveBeenCalledWith('daily_orders');
      expect(fromMock).toHaveBeenCalledWith('finance_transactions');
    });
    expect(salaryPreviewMock).toHaveBeenCalledWith('2026-04');
    releasePreview();

    await expect(pending).resolves.toMatchObject({ totalSalaries: 0 });
  });

  it('pages daily orders past the 1000-row cap in a stable id order', async () => {
    const calls: RecordedCall[] = [];
    salaryPreviewMock.mockResolvedValue([]);
    fromMock.mockImplementation((table: string) => (table === 'daily_orders'
      ? pagedTable(idRows(1001, { app_id: 'a1', orders_count: 1, apps: { name: 'App' } }), calls)
      : pagedTable([])));

    const stats = await financeService.getPlatformStats('2026-04');

    expect(stats.platforms).toEqual([expect.objectContaining({ appId: 'a1', orders: 1001 })]);
    expect(callsTo(calls, 'order')).toContainEqual(['id']);
    expect(callsTo(calls, 'range')).toEqual([[0, 999], [1000, 1999]]);
  });
});
