import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryBuilder, type MockQueryResult } from '@shared/test/mocks/supabaseClientMock';
import { resetMockTableResults } from '@shared/test/mocks/serviceLayerTestUtils';

const { tableResults, fromMock } = vi.hoisted(() => {
  const tableResultsLocal: Record<string, MockQueryResult> = {};
  return {
    tableResults: tableResultsLocal,
    fromMock: vi.fn((table: string) =>
      createQueryBuilder(tableResultsLocal[table] ?? { data: null, error: null }),
    ),
  };
});

vi.mock('@services/supabase/client', () => ({
  supabase: { from: fromMock },
}));

import { leaveService } from './leaveService';

describe('leaveService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetMockTableResults(tableResults);
  });

  describe('getBalances', () => {
    it('يحوّل الأعمدة الرقمية إلى أرقام حتى لو رجعت نصوصاً', async () => {
      // PostgREST يُرجع numeric كرقم JSON عادةً، لكن نصاً واحداً يمر دون خطأ نوعي
      // ويحوّل كل جمع لاحق إلى ربط نصي فيفسد الرصيد بصمت. هذا الاختبار يثبت أن
      // التحويل يحدث عند حدود الخدمة لا في واجهة المستخدم.
      tableResults.leave_balances = {
        data: [
          {
            employee_id: 'e1',
            employee_name: 'أحمد',
            opening_days: '5',
            accrued_days: '1.75',
            carryover_days: '0',
            adjustment_days: '0',
            used_days: '2',
            encashed_days: '0',
            settled_days: '4.75',
            pending_days: '1',
            available_days: '3.75',
          },
        ],
        error: null,
      };

      const [balance] = await leaveService.getBalances();

      expect(balance.accrued_days).toBe(1.75);
      expect(balance.settled_days).toBe(4.75);
      expect(balance.available_days).toBe(3.75);
      // الإثبات الفعلي: الجمع يعطي رقماً لا سلسلة نصية.
      expect(balance.accrued_days + balance.opening_days).toBe(6.75);
    });

    it('يعوّض القيم الغائبة أو غير الرقمية بصفر بدل NaN', async () => {
      tableResults.leave_balances = {
        data: [{ employee_id: 'e1', employee_name: 'أحمد', accrued_days: null, settled_days: 'abc' }],
        error: null,
      };

      const [balance] = await leaveService.getBalances();

      expect(balance.accrued_days).toBe(0);
      expect(balance.settled_days).toBe(0);
      expect(Number.isNaN(balance.available_days)).toBe(false);
    });

    it('يحافظ على الرصيد السالب ولا يصفّره', async () => {
      tableResults.leave_balances = {
        data: [{ employee_id: 'e1', employee_name: 'أحمد', available_days: '-3.5' }],
        error: null,
      };

      const [balance] = await leaveService.getBalances();
      expect(balance.available_days).toBe(-3.5);
    });

    it('يرجع مصفوفة فارغة عندما لا توجد بيانات', async () => {
      tableResults.leave_balances = { data: null, error: null };
      await expect(leaveService.getBalances()).resolves.toEqual([]);
    });
  });

  describe('getEmployeeLedger', () => {
    it('يحوّل أيام الحركة إلى رقم ويحافظ على الإشارة السالبة', async () => {
      tableResults.leave_ledger = {
        data: [
          {
            id: 'l1',
            employee_id: 'e1',
            entry_date: '2026-08-01',
            days: '-5',
            source: 'request',
            ref_id: null,
            note: null,
            created_by: null,
            created_at: '2026-08-01T00:00:00Z',
          },
        ],
        error: null,
      };

      const [entry] = await leaveService.getEmployeeLedger('e1');
      expect(entry.days).toBe(-5);
      expect(entry.source).toBe('request');
    });
  });

  describe('insertOpeningBalances', () => {
    it('لا يستدعي قاعدة البيانات إطلاقاً عندما تكون القائمة فارغة', async () => {
      await expect(leaveService.insertOpeningBalances([])).resolves.toBe(0);
      expect(fromMock).not.toHaveBeenCalled();
    });

    it('يقيّد الأرصدة ويرجع عددها', async () => {
      tableResults.leave_ledger = { data: null, error: null };
      const saved = await leaveService.insertOpeningBalances([
        { employee_id: 'e1', days: 12 },
        { employee_id: 'e2', days: 7.5 },
      ]);

      expect(saved).toBe(2);
      expect(fromMock).toHaveBeenCalledWith('leave_ledger');
    });
  });
});
