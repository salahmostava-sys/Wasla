import { beforeEach, describe, expect, it, vi } from 'vitest';

const { fromMock, rpcMock, getSessionMock, invokeMock, callServerFunctionMock } = vi.hoisted(() => ({
  fromMock: vi.fn(),
  rpcMock: vi.fn(),
  getSessionMock: vi.fn(),
  invokeMock: vi.fn(),
  callServerFunctionMock: vi.fn(),
}));

vi.mock('@services/supabase/client', () => ({
  supabase: {
    from: fromMock,
    rpc: rpcMock,
    auth: {
      getSession: getSessionMock,
    },
    functions: {
      invoke: invokeMock,
    },
  },
}));

vi.mock('@services/serverFunction', () => ({
  callServerFunction: callServerFunctionMock,
}));

import { salaryService, getTierSalaryExplanationLines } from './salaryService';
import type { SalarySchemeTier } from './salaryService';
import { ServiceError } from '@services/serviceError';

describe('salaryService', () => {
  let tableMocks: Record<string, any>;

  beforeEach(() => {
    vi.clearAllMocks();
    invokeMock.mockReset();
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
      p.in = vi.fn().mockReturnValue(p);
      p.or = vi.fn().mockReturnValue(p);
      p.gte = vi.fn().mockReturnValue(p);
      p.lte = vi.fn().mockReturnValue(p);
      p.order = vi.fn().mockReturnValue(p);
      p.limit = vi.fn().mockReturnValue(p);
      p.range = vi.fn().mockReturnValue(p);
      p.single = vi.fn().mockResolvedValue(mockObj);
      p.maybeSingle = vi.fn().mockResolvedValue(mockObj);
      return p;
    });
  });

  describe('getTierSalaryExplanationLines', () => {
    it('returns empty if no tiers', () => {
      expect(getTierSalaryExplanationLines(10, [], null, null)).toEqual([]);
    });

    it('returns per order band format', () => {
      const tiers: SalarySchemeTier[] = [{ from_orders: 1, to_orders: 10, price_per_order: 5, tier_order: 1, tier_type: 'per_order_band' }];
      const res = getTierSalaryExplanationLines(5, tiers, null, null);
      expect(res[0]).toContain('5 × 5');
    });

    it('returns fixed amount format', () => {
      const tiers: SalarySchemeTier[] = [{ from_orders: 1, to_orders: 10, price_per_order: 50, tier_order: 1, tier_type: 'fixed_amount' }];
      const res = getTierSalaryExplanationLines(5, tiers, null, null);
      expect(res[0]).toContain('مبلغ ثابت');
    });

    it('returns base plus incremental format', () => {
      const tiers: SalarySchemeTier[] = [{ from_orders: 1, to_orders: 10, price_per_order: 50, tier_order: 1, tier_type: 'base_plus_incremental', incremental_threshold: 5, incremental_price: 2 }];
      const res = getTierSalaryExplanationLines(8, tiers, null, null);
      expect(res[0]).toContain('50 + (8 - 5) × 2');
    });

    it('returns total multiplier format', () => {
      const tiers: SalarySchemeTier[] = [
        { from_orders: 1, to_orders: 10, price_per_order: 5, tier_order: 1, tier_type: 'total_multiplier' },
        { from_orders: 11, to_orders: null, price_per_order: 10, tier_order: 2, tier_type: 'total_multiplier' }
      ];
      const res = getTierSalaryExplanationLines(15, tiers, 20, 100);
      expect(res[0]).toContain('10 × 5 + 5 × 10');
    });

    it('adds target bonus', () => {
      const tiers: SalarySchemeTier[] = [{ from_orders: 1, to_orders: null, price_per_order: 5, tier_order: 1, tier_type: 'fixed_amount' }];
      const res = getTierSalaryExplanationLines(20, tiers, 10, 100);
      expect(res).toHaveLength(2);
      expect(res[1]).toContain('مكافأة الهدف');
    });
  });

  describe('calculateTierSalary', () => {
    it('returns 0 for no tiers or orders', () => {
      expect(salaryService.calculateTierSalary(0, [], null, null)).toBe(0);
    });

    it('calculates fixed amount', () => {
      const tiers: SalarySchemeTier[] = [{ from_orders: 1, to_orders: 10, price_per_order: 50, tier_order: 1, tier_type: 'fixed_amount' }];
      expect(salaryService.calculateTierSalary(5, tiers, null, null)).toBe(50);
    });

    it('calculates base plus incremental', () => {
      const tiers: SalarySchemeTier[] = [{ from_orders: 1, to_orders: 10, price_per_order: 50, tier_order: 1, tier_type: 'base_plus_incremental', incremental_threshold: 5, incremental_price: 2 }];
      expect(salaryService.calculateTierSalary(8, tiers, null, null)).toBe(56);
    });

    it('calculates per order band', () => {
      const tiers: SalarySchemeTier[] = [{ from_orders: 1, to_orders: 10, price_per_order: 5, tier_order: 1, tier_type: 'per_order_band' }];
      expect(salaryService.calculateTierSalary(5, tiers, null, null)).toBe(25);
    });

    it('calculates total multiplier', () => {
      const tiers: SalarySchemeTier[] = [
        { from_orders: 1, to_orders: 10, price_per_order: 5, tier_order: 1, tier_type: 'total_multiplier' },
        { from_orders: 11, to_orders: null, price_per_order: 10, tier_order: 2, tier_type: 'total_multiplier' }
      ];
      expect(salaryService.calculateTierSalary(15, tiers, 20, 100)).toBe(100); // 50 + 50
    });

    it('adds target bonus', () => {
      const tiers: SalarySchemeTier[] = [{ from_orders: 1, to_orders: null, price_per_order: 50, tier_order: 1, tier_type: 'fixed_amount' }];
      expect(salaryService.calculateTierSalary(20, tiers, 10, 100)).toBe(150);
    });
  });

  describe('calculateFixedMonthlySalary', () => {
    it('calculates correctly', () => {
      expect(salaryService.calculateFixedMonthlySalary(3000, 15)).toBe(1500);
      expect(salaryService.calculateFixedMonthlySalary(0, 15)).toBe(0);
    });
  });


  describe('getPricingRulesForApps', () => {
    it('returns grouped rules', async () => {
      tableMocks.pricing_rules = { data: [{ app_id: 'app1', id: '1' }], error: null };
      const res = await salaryService.getPricingRulesForApps(['app1']);
      expect(res.app1).toHaveLength(1);
    });
    
    it('returns empty for no apps', async () => {
      const res = await salaryService.getPricingRulesForApps([]);
      expect(res).toEqual({});
    });
  });

  describe('getOrderCount', () => {
    it('returns order count sum', async () => {
      tableMocks.daily_orders = { data: [{ orders_count: 5 }, { orders_count: 10 }], error: null };
      const res = await salaryService.getOrderCount('e1', 'a1', '2026-03');
      expect(res).toBe(15);
    });
  });

  describe('applyPricingRules', () => {
    it('returns 0 if no rule matched', () => {
      expect(salaryService.applyPricingRules([], 10).salary).toBe(0);
    });
    
    it('applies fixed rule', () => {
      expect(salaryService.applyPricingRules([{ min_orders: 1, max_orders: 20, rule_type: 'fixed', fixed_salary: 100 } as any], 10).salary).toBe(100);
    });
    
    it('applies per_order rule', () => {
      expect(salaryService.applyPricingRules([{ min_orders: 1, max_orders: 20, rule_type: 'per_order', rate_per_order: 10 } as any], 10).salary).toBe(100);
    });
    
    it('applies hybrid rule', () => {
      expect(salaryService.applyPricingRules([{ min_orders: 1, max_orders: 20, rule_type: 'hybrid', fixed_salary: 50, rate_per_order: 5 } as any], 10).salary).toBe(100);
    });
  });

  describe('calculateSalaryByRules', () => {
    it('returns calculated salary', async () => {
      tableMocks.pricing_rules = { data: [{ min_orders: 1, max_orders: 20, rule_type: 'fixed', fixed_salary: 100 }], error: null };
      tableMocks.daily_orders = { data: [{ orders_count: 10 }], error: null };
      const res = await salaryService.calculateSalaryByRules('e1', 'a1', '2026-03');
      expect(res.salary).toBe(100);
    });
  });

  describe('calculateSalaryForEmployeeMonth', () => {
    it('returns salary calculation for employee month', async () => {
      callServerFunctionMock.mockResolvedValue({ net_salary: 1000 });

      const result = await salaryService.calculateSalaryForEmployeeMonth(
        '123e4567-e89b-12d3-a456-426614174000',
        '2026-03',
        'cash',
        100,
        'Penalty'
      );
      expect(result).toEqual({ net_salary: 1000 });
      expect(callServerFunctionMock).toHaveBeenCalledWith('salary-engine', {
        mode: 'employee',
        employee_id: '123e4567-e89b-12d3-a456-426614174000',
        month_year: '2026-03',
        payment_method: 'cash',
        manual_deduction: 100,
        manual_deduction_note: 'Penalty',
      });
    });
    
    it('throws error when auth fails', async () => {
      callServerFunctionMock.mockRejectedValueOnce(new Error('Not authenticated'));
      await expect(
        salaryService.calculateSalaryForEmployeeMonth('123e4567-e89b-12d3-a456-426614174000', '2026-03')
      ).rejects.toThrow();
    });
  });

  describe('calculateSalaryForMonth', () => {
    it('returns monthly salary calculation', async () => {
      callServerFunctionMock.mockResolvedValue({ success: true });
      const res = await salaryService.calculateSalaryForMonth({ monthYear: '2024-05', paymentMethod: 'bank' });
      expect(res).toEqual({ success: true });
      expect(callServerFunctionMock).toHaveBeenCalledWith('salary-engine', {
        mode: 'month',
        month_year: '2024-05',
        payment_method: 'bank',
      });
    });
  });

  describe('getSalaryPreviewForMonth', () => {
    it('returns salary preview rows from a direct array response', async () => {
      callServerFunctionMock.mockResolvedValue([{ eId: 'e1' }]);
      const res = await salaryService.getSalaryPreviewForMonth('2024-05');
      expect(res).toEqual([{ eId: 'e1' }]);
    });

    it('unwraps salary-engine payloads wrapped in { data }', async () => {
      callServerFunctionMock.mockResolvedValue({ data: [{ eId: 'e2' }] });
      const res = await salaryService.getSalaryPreviewForMonth('2026-03');
      expect(res).toEqual([{ eId: 'e2' }]);
    });

    it('propagates salary-engine failures', async () => {
      callServerFunctionMock.mockRejectedValueOnce(new Error('network error'));
      await expect(salaryService.getSalaryPreviewForMonth('2026-03')).rejects.toThrow('network error');
    });
  });

  describe('getPagedByMonth', () => {
    it('returns paged records', async () => {
      fromMock.mockImplementation(() => {
        const p: any = Promise.resolve({ data: [{ id: '1' }], count: 1, error: null });
        p.select = vi.fn().mockReturnValue(p);
        p.order = vi.fn().mockReturnValue(p);
        p.range = vi.fn().mockReturnValue(p);
        p.eq = vi.fn().mockReturnValue(p);
        p.or = vi.fn().mockReturnValue(p);
        return p;
      });
      const res = await salaryService.getPagedByMonth({ monthYear: '2026-03', page: 1, pageSize: 10, filters: { branch: 'makkah', search: 'x', approved: 'approved' } });
      expect(res.rows).toHaveLength(1);
    });
  });

  describe('exportMonth', () => {
    it('fetches chunked records', async () => {
      let callCount = 0;
      fromMock.mockImplementation(() => {
        callCount++;
        const data = callCount === 1 ? [{ id: '1' }, { id: '2' }] : [];
        const p: any = Promise.resolve({ data, count: 2, error: null });
        p.select = vi.fn().mockReturnValue(p);
        p.order = vi.fn().mockReturnValue(p);
        p.range = vi.fn().mockReturnValue(p);
        p.eq = vi.fn().mockReturnValue(p);
        p.or = vi.fn().mockReturnValue(p);
        return p;
      });
      const res = await salaryService.exportMonth({ monthYear: '2026-03', chunkSize: 2, maxRows: 4 });
      expect(res).toHaveLength(2);
    });
  });

  describe('getMonthRecordsForSalaryContext', () => {
    it('fetches records', async () => {
      let rangeCallCount = 0;
      fromMock.mockImplementation(() => {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          order: vi.fn().mockReturnThis(),
          range: vi.fn().mockImplementation((_offset) => {
            rangeCallCount++;
            const data = rangeCallCount <= 2 ? [{ id: '1' }] : [];
            return Promise.resolve({ data, error: null });
          })
        };
      });
      const res = await salaryService.getMonthRecordsForSalaryContext('2026-03');
      // page 0 (detect) -> page 1 (has data) -> page 2 (no data)
      expect(res).toHaveLength(1);
    });

    it('orders by a unique column before ranging over the paginated fetch', async () => {
      // Regression: this paginated with .range() and NO ORDER BY at all, so an
      // approved record could be skipped by both pages and reappear as pending.
      const orderCalls: unknown[][] = [];
      const builder: Record<string, ReturnType<typeof vi.fn>> = {
        select: vi.fn(() => builder),
        eq: vi.fn(() => builder),
        order: vi.fn((...args: unknown[]) => { orderCalls.push(args); return builder; }),
        range: vi.fn(() => Promise.resolve({ data: [], error: null })),
      };
      fromMock.mockImplementation(() => builder);

      await salaryService.getMonthRecordsForSalaryContext('2026-03');

      // The column-detection probe discards its row and needs no order; only
      // the real paginated fetch (one page, since it returns no data) does.
      expect(orderCalls).toEqual([['id']]);
    });

    it('pages in 1000-row windows until a short page, and wraps a failure in a ServiceError', async () => {
      const full = Array.from({ length: 1000 }, (_, i) => ({ id: `r${i}` }));
      const ranges: unknown[][] = [];
      const failure = new Error('rls denied');
      const results = [
        { data: [], error: null }, // column-detection probe
        { data: full, error: null },
        { data: null, error: failure },
      ];
      const builder: Record<string, ReturnType<typeof vi.fn>> = {
        select: vi.fn(() => builder),
        eq: vi.fn(() => builder),
        order: vi.fn(() => builder),
        range: vi.fn((...args: unknown[]) => { ranges.push(args); return Promise.resolve(results.shift()); }),
      };
      fromMock.mockImplementation(() => builder);

      const rejection = await salaryService.getMonthRecordsForSalaryContext('2026-03').catch((e: unknown) => e);

      expect(ranges).toEqual([[0, 0], [0, 999], [1000, 1999]]);
      expect(rejection).toBeInstanceOf(ServiceError);
      expect((rejection as ServiceError).cause).toBe(failure);
    });
  });

  describe('upsert', () => {
    it('returns upserted record', async () => {
      tableMocks.salary_records = { data: { id: '1', employee_id: 'e1' }, error: null };
      const res = await salaryService.upsert({ employee_id: 'e1', month_year: '2026-03' });
      expect(res).toEqual({ id: '1', employee_id: 'e1' });
    });
    it('throws on database error', async () => {
      tableMocks.salary_records = { data: null, error: new Error('conflict') };
      await expect(salaryService.upsert({ employee_id: 'e1', month_year: '2026-03' })).rejects.toThrow('conflict');
    });
  });

  describe('upsertMany', () => {
    it('completes without error on success', async () => {
      tableMocks.salary_records = { error: null };
      await expect(salaryService.upsertMany([{ employee_id: 'e1' }])).resolves.toBeUndefined();
    });
  });

  describe('update', () => {
    it('returns updated record', async () => {
      tableMocks.salary_records = { data: { id: '1', notes: 'x' }, error: null };
      const res = await salaryService.update('1', { notes: 'x' });
      expect(res).toEqual({ id: '1', notes: 'x' });
    });
  });

  describe('delete', () => {
    it('completes without error on success', async () => {
      tableMocks.salary_records = { error: null };
      await expect(salaryService.delete('1')).resolves.toBeUndefined();
    });
  });

  describe('salary approval endpoint', () => {
    const approvalRecord = {
      employee_id: 'e1',
      month_year: '2026-03',
      base_salary: 5000,
      allowances: 200,
      attendance_deduction: 0,
      advance_deduction: 100,
      external_deduction: 0,
      manual_deduction: 0,
      net_salary: 5100,
      payment_method: 'bank' as const,
      sheet_snapshot: { netSalary: 5100 },
      expected_version: 3,
    };

    it('approves through the transactional RPC and returns database versions', async () => {
      rpcMock.mockResolvedValue({
        data: [{ employee_id: 'e1', id: 'salary-1', version: 4 }],
        error: null,
      });

      const result = await salaryService.approveSalaryRecords([approvalRecord]);

      expect(rpcMock).toHaveBeenCalledWith('approve_salary_records', {
        p_records: [approvalRecord],
      });
      expect(result).toEqual([{ employee_id: 'e1', id: 'salary-1', version: 4 }]);
    });

    it('unapproves through the RPC with optimistic concurrency', async () => {
      rpcMock.mockResolvedValue({
        data: [{ employee_id: 'e1', id: 'salary-1', version: 5 }],
        error: null,
      });

      const result = await salaryService.unapproveSalaryRecord('e1', '2026-03', 4);

      expect(rpcMock).toHaveBeenCalledWith('unapprove_salary_record', {
        p_employee_id: 'e1',
        p_month_year: '2026-03',
        p_expected_version: 4,
      });
      expect(result).toEqual({ employee_id: 'e1', id: 'salary-1', version: 5 });
    });

    it('rejects an endpoint error without falling back to a direct table write', async () => {
      rpcMock.mockResolvedValue({
        data: null,
        error: { code: 'PT409', message: 'salary changed' },
      });

      await expect(salaryService.approveSalaryRecords([approvalRecord])).rejects.toThrow(
        'salary changed',
      );
      expect(fromMock).not.toHaveBeenCalled();
    });

    it('marks payment through the single atomic RPC and returns its authoritative state', async () => {
      const payment = {
        salary_id: 'salary-1',
        employee_id: 'e1',
        month_year: '2026-03',
        payment_state: 'paid',
        paid_at: '2026-03-31T12:00:00.000Z',
        paid_by: 'user-1',
        already_paid: false,
        settled_installment_ids: ['installment-1'],
      };
      rpcMock.mockResolvedValue({ data: [payment], error: null });

      await expect(salaryService.markSalaryPaid('salary-1')).resolves.toEqual(payment);
      expect(rpcMock).toHaveBeenCalledWith('pay_salary', {
        p_salary_id: 'salary-1',
      });
      expect(fromMock).not.toHaveBeenCalled();
    });

    it('preserves an already-paid response for idempotent UI feedback', async () => {
      const payment = {
        salary_id: 'salary-1',
        employee_id: 'e1',
        month_year: '2026-03',
        payment_state: 'paid',
        paid_at: '2026-03-31T12:00:00.000Z',
        paid_by: 'user-1',
        already_paid: true,
        settled_installment_ids: [],
      };
      rpcMock.mockResolvedValue({ data: [payment], error: null });

      await expect(salaryService.markSalaryPaid('salary-1')).resolves.toMatchObject({
        already_paid: true,
      });
    });
  });

  describe('getMonthTotal', () => {
    it('returns sum', async () => {
      tableMocks.salary_records = { data: [{ net_salary: 100 }, { net_salary: 200 }], error: null };
      const res = await salaryService.getMonthTotal('2026-03');
      expect(res).toBe(300);
    });
  });


});
