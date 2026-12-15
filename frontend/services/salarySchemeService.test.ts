import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryBuilder, type MockQueryResult } from '@shared/test/mocks/supabaseClientMock';
import { resetMockTableResults } from '@shared/test/mocks/serviceLayerTestUtils';

const { tableResults, fromMock, rpc } = vi.hoisted(() => {
  const tableResultsLocal: Record<string, MockQueryResult> = {};
  return {
    rpc: vi.fn(),
    tableResults: tableResultsLocal,
    fromMock: vi.fn((table: string) => createQueryBuilder(tableResultsLocal[table] ?? { data: null, error: null })),
  };
});

vi.mock('@services/supabase/client', () => ({
  supabase: {
    from: fromMock,
    rpc,
  },
}));


import { salarySchemeService } from './salarySchemeService';

describe('salarySchemeService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetMockTableResults(tableResults);
  });

  describe('getSchemes', () => {
    it('returns schemes successfully', async () => {
      tableResults.salary_schemes = { data: [{ id: 'scheme1' }], error: null };
      const result = await salarySchemeService.getSchemes();
      expect(fromMock).toHaveBeenCalledWith('salary_schemes');
      expect(result).toEqual([{ id: 'scheme1' }]);
    });
  });

  describe('getTiers', () => {
    it('returns tiers', async () => {
      tableResults.salary_scheme_tiers = { data: [{ id: 'tier1' }], error: null };
      const res = await salarySchemeService.getTiers();
      expect(fromMock).toHaveBeenCalledWith('salary_scheme_tiers');
      expect(res).toEqual([{ id: 'tier1' }]);
    });
  });

  describe('getSnapshots', () => {
    it('returns snapshots', async () => {
      tableResults.scheme_month_snapshots = { data: [{ scheme_id: 's1', month_year: '2024-05' }], error: null };
      const res = await salarySchemeService.getSnapshots();
      expect(fromMock).toHaveBeenCalledWith('scheme_month_snapshots');
      expect(res).toEqual([{ scheme_id: 's1', month_year: '2024-05' }]);
    });
  });

  describe('saveSchemeWithTiers', () => {
    const payload = { name: 'Monthly', scheme_type: 'fixed_monthly' as const, monthly_amount: 2000, target_orders: null, target_bonus: null };

    it('creates and links in one call', async () => {
      rpc.mockResolvedValueOnce({ data: 's1', error: null });
      await expect(salarySchemeService.saveSchemeWithTiers({ payload, tiers: [], assignAppId: 'a1' })).resolves.toBe('s1');
      expect(rpc).toHaveBeenCalledWith('save_salary_scheme_with_tiers', expect.objectContaining({ p_assign_app_id: 'a1' }));
      expect(fromMock).not.toHaveBeenCalled();
    });

    it.each([undefined, 's1'])('does not write individual tables without RPC for %s', async schemeId => {
      rpc.mockResolvedValueOnce({ data: null, error: { code: 'PGRST202' } });
      await expect(salarySchemeService.saveSchemeWithTiers({ schemeId, payload, tiers: [] })).rejects.toThrow(/تحديث قاعدة البيانات/);
      expect(fromMock).not.toHaveBeenCalled();
    });

    it('does not retry a save with an ambiguous result', async () => {
      rpc.mockResolvedValueOnce({ data: null, error: null });
      await expect(salarySchemeService.saveSchemeWithTiers({ payload, tiers: [] })).rejects.toThrow(/تأكيد الحفظ/);
      expect(rpc).toHaveBeenCalledTimes(1);
      expect(fromMock).not.toHaveBeenCalled();
    });
  });

  describe('updateSchemeStatus', () => {
    it('updates status', async () => {
      tableResults.salary_schemes = { data: null, error: null };
      await salarySchemeService.updateSchemeStatus('s1', 'active');
      expect(fromMock).toHaveBeenCalledWith('salary_schemes');
    });
  });

  describe('upsertSnapshot', () => {
    it('upserts a scheme snapshot successfully', async () => {
      tableResults.scheme_month_snapshots = { data: null, error: null };
      const snapshot = { name: 'New Scheme' };
      await salarySchemeService.upsertSnapshot('scheme1', '2026-03', snapshot);
      expect(fromMock).toHaveBeenCalledWith('scheme_month_snapshots');
    });

    it('throws error when supabase fails', async () => {
      tableResults.scheme_month_snapshots = { data: null, error: new Error('db error') };
      await expect(
        salarySchemeService.upsertSnapshot('scheme1', '2026-03', {})
      ).rejects.toThrow('db error');
    });
  });

  describe('deleteSnapshot', () => {
    it('deletes snapshot', async () => {
      tableResults.scheme_month_snapshots = { data: null, error: null };
      await salarySchemeService.deleteSnapshot('s1', '2024-05');
      expect(fromMock).toHaveBeenCalledWith('scheme_month_snapshots');
    });
  });
});
