import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryBuilder, type MockQueryResult } from '@shared/test/mocks/supabaseClientMock';
import { resetMockTableResults } from '@shared/test/mocks/serviceLayerTestUtils';

const { tableResults, queryCalls, fromMock, rpcMock } = vi.hoisted(() => {
  const tableResultsLocal: Record<string, MockQueryResult> = {};
  const queryCallsLocal: Array<{ table: string; method: string; args: unknown[] }> = [];
  return {
    rpcMock: vi.fn(async () => ({ data: null, error: null })),
    tableResults: tableResultsLocal,
    queryCalls: queryCallsLocal,
    fromMock: vi.fn((table: string) =>
      createQueryBuilder(
        tableResultsLocal[table] ?? { data: null, error: null },
        (method, args) => queryCallsLocal.push({ table, method, args }),
      ),
    ),
  };
});

vi.mock('@services/supabase/client', () => ({
  supabase: { from: fromMock, rpc: rpcMock },
}));

import { leaveService } from './leaveService';

describe('leaveService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    queryCalls.length = 0;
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

    it('يبقي المنتهي خدمته إذا كان لديه رصيد قيد التصفية ويستبعد الرصيد الصفري', async () => {
      tableResults.leave_balances = {
        data: [
          { employee_id: 'e-active', employee_name: 'نشط', available_days: '10' },
          { employee_id: 'e-absconded', employee_name: 'هارب', available_days: '5' },
          { employee_id: 'e-ended-open', employee_name: 'منتهي وله رصيد', settled_days: '0', available_days: '8' },
          { employee_id: 'e-ended-zero', employee_name: 'منتهي ومصفى', settled_days: '0', available_days: '0' },
        ],
        error: null,
      };
      tableResults.employees = {
        data: [
          { id: 'e-active', join_date: '2024-01-01', status: 'active', sponsorship_status: 'sponsored' },
          { id: 'e-absconded', join_date: '2024-01-01', status: 'active', sponsorship_status: 'absconded' },
          { id: 'e-ended-open', join_date: '2024-01-01', status: 'ended', sponsorship_status: 'terminated' },
          { id: 'e-ended-zero', join_date: '2024-01-01', status: 'ended', sponsorship_status: 'terminated' },
        ],
        error: null,
      };

      const balances = await leaveService.getBalances();
      expect(balances.map((balance) => balance.employee_id)).toEqual(['e-active', 'e-ended-open']);
      expect(balances[1]).toMatchObject({
        is_terminated: true,
        employee_status: 'ended',
      });
    });

    it('يحتسب التذكرة المصدرة حتى لو أُلغي طلب الإجازة لاحقاً', async () => {
      tableResults.leave_balances = {
        data: [{ employee_id: 'e1', employee_name: 'أحمد', settled_days: '10', available_days: '10' }],
        error: null,
      };
      tableResults.employees = {
        data: [{ id: 'e1', join_date: '2024-01-01', status: 'active', sponsorship_status: 'sponsored' }],
        error: null,
      };
      tableResults.leave_requests = {
        data: [{
          employee_id: 'e1',
          end_date: '2026-08-20',
          status: 'cancelled',
          reason: 'إجازة أُلغيت بعد إصدار التذكرة',
          includes_flight_ticket: true,
          flight_ticket_status: 'issued',
          flight_ticket_issued_at: '2026-08-10T12:00:00Z',
        }],
        error: null,
      };

      const [balance] = await leaveService.getBalances();

      expect(balance.last_leave_end_date).toBeNull();
      expect(balance.last_ticket_date).toBe('2026-08-10');
      expect(queryCalls).toContainEqual({
        table: 'leave_requests',
        method: 'or',
        args: ['status.eq.approved,flight_ticket_status.eq.issued'],
      });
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

  describe('addAdjustment', () => {
    it('يمر عبر دالة التصحيح المشروطة بصلاحية الاعتماد لا بإدخال مباشر في الدفتر', async () => {
      await leaveService.addAdjustment('e1', 5, 'تصحيح');

      expect(rpcMock).toHaveBeenCalledWith('add_leave_adjustment', {
        p_employee_id: 'e1',
        p_days: 5,
        p_note: 'تصحيح',
      });
      expect(fromMock).not.toHaveBeenCalledWith('leave_ledger');
    });
  });

  describe('getBalances errors', () => {
    it('يرمي خطأ عندما يفشل استعلام الموظفين', async () => {
      tableResults.leave_balances = { data: [], error: null };
      tableResults.employees = { data: null, error: { message: 'employees query failed', code: '42P01' } as any };
      tableResults.leave_requests = { data: [], error: null };

      await expect(leaveService.getBalances()).rejects.toThrow();
    });

    it('يرمي خطأ عندما يفشل استعلام طلبات الإجازة', async () => {
      tableResults.leave_balances = { data: [], error: null };
      tableResults.employees = { data: [], error: null };
      tableResults.leave_requests = { data: null, error: { message: 'requests query failed', code: '42P01' } as any };

      await expect(leaveService.getBalances()).rejects.toThrow();
    });
  });

  describe('getRequests & flight tickets', () => {
    it('يقرأ أعمدة التذاكر الصريحة وحالاتها بدقة', async () => {
      tableResults.leave_requests = {
        data: [
          {
            id: 'r1',
            employee_id: 'e1',
            leave_type_id: 'lt1',
            start_date: '2026-09-01',
            end_date: '2026-09-10',
            calendar_days: '10',
            holiday_extension_days: '0',
            deducted_days: '10',
            status: 'approved',
            reason: 'إجازة سنوية',
            includes_flight_ticket: true,
            flight_ticket_status: 'issued',
            flight_ticket_issued_at: '2026-09-02T10:00:00Z',
            flight_ticket_notes: 'تذكرة الرياض - القاهرة',
          },
        ],
        error: null,
      };

      const [req] = await leaveService.getRequests();
      expect(req.includes_flight_ticket).toBe(true);
      expect(req.flight_ticket_status).toBe('issued');
      expect(req.flight_ticket_issued_at).toBe('2026-09-02T10:00:00Z');
      expect(req.flight_ticket_notes).toBe('تذكرة الرياض - القاهرة');
    });

    it('يستنتج حالة التذكرة القديمة من حالة طلب الإجازة عندما تكون القيمة الصريحة none', async () => {
      tableResults.leave_requests = {
        data: [{
          id: 'r-legacy',
          employee_id: 'e1',
          leave_type_id: 'lt1',
          start_date: '2026-09-01',
          end_date: '2026-09-10',
          calendar_days: '10',
          holiday_extension_days: '0',
          deducted_days: '10',
          status: 'cancelled',
          reason: '[FLIGHT_TICKET] إجازة قديمة ملغاة',
          includes_flight_ticket: false,
          flight_ticket_status: 'none',
        }],
        error: null,
      };

      const [req] = await leaveService.getRequests();

      expect(req.includes_flight_ticket).toBe(true);
      expect(req.flight_ticket_status).toBe('cancelled');
    });

    it('يحدّث حالة تذكرة السفر صراحة', async () => {
      tableResults.leave_requests = { data: null, error: null };
      await leaveService.updateFlightTicketStatus('r1', 'issued', 'تم الحجز على طيران ناس', '2026-09-05T12:00:00Z');
      expect(fromMock).toHaveBeenCalledWith('leave_requests');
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

describe('leaveService full reads', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('getBalances pages balances, employees and requests with unique orders', async () => {
    const calls: Record<string, RecordedCall[]> = {};
    const tables: Record<string, unknown[]> = {
      leave_balances: Array.from({ length: 1001 }, (_, index) => ({ employee_id: `e${index}`, employee_name: `E${index}` })),
      employees: Array.from({ length: 1001 }, (_, index) => ({ id: `e${index}`, status: 'active', sponsorship_status: 'sponsored' })),
      leave_requests: [],
    };
    fromMock.mockImplementation((table: string) => {
      calls[table] ??= [];
      return pagedTable(tables[table] ?? [], calls[table]);
    });

    const balances = await leaveService.getBalances();

    expect(balances.length).toBeGreaterThan(1000);
    expect(callsTo(calls.leave_balances, 'order')).toEqual([['employee_name'], ['employee_id'], ['employee_name'], ['employee_id']]);
    expect(callsTo(calls.employees, 'range')).toEqual([[0, 999], [1000, 1999]]);
    expect(callsTo(calls.leave_requests, 'order')).toEqual([
      ['end_date', { ascending: false }],
      ['id', { ascending: false }],
    ]);
  });

  it('getRequests returns every request past the 1000-row cap', async () => {
    const calls: RecordedCall[] = [];
    fromMock.mockImplementation(() => pagedTable(idRows(1001, { status: 'pending' }), calls));

    await expect(leaveService.getRequests()).resolves.toHaveLength(1001);

    expect(callsTo(calls, 'order').slice(0, 2)).toEqual([
      ['created_at', { ascending: false }],
      ['id', { ascending: false }],
    ]);
    expect(callsTo(calls, 'range')).toEqual([[0, 999], [1000, 1999]]);
  });
});

describe('leaveService — absence & travel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    queryCalls.length = 0;
    resetMockTableResults(tableResults);
    // Earlier paging tests replace the implementation; restore the recording builder.
    fromMock.mockImplementation((table: string) =>
      createQueryBuilder(
        tableResults[table] ?? { data: null, error: null },
        (method, args) => queryCalls.push({ table, method, args }),
      ),
    );
  });

  it('records a return through record_leave_return', async () => {
    await leaveService.recordReturn('r1', '2026-12-08', 'ok');
    expect(rpcMock).toHaveBeenCalledWith('record_leave_return', {
      p_request_id: 'r1',
      p_returned_on: '2026-12-08',
      p_note: 'ok',
    });
  });

  it('undoes a return by sending a null date and note', async () => {
    await leaveService.recordReturn('r1', null);
    expect(rpcMock).toHaveBeenCalledWith('record_leave_return', {
      p_request_id: 'r1',
      p_returned_on: null,
      p_note: null,
    });
  });

  it('clears the visa fields when the request is no longer travel', async () => {
    tableResults.leave_requests = { data: null, error: null };
    await leaveService.updateTravelDetails('r1', {
      is_travel: false,
      exit_reentry_visa_no: 'X',
      exit_reentry_visa_expiry: '2027-01-01',
    });
    expect(queryCalls).toContainEqual({
      table: 'leave_requests',
      method: 'update',
      args: [{ is_travel: false, exit_reentry_visa_no: null, exit_reentry_visa_expiry: null }],
    });
    expect(queryCalls).toContainEqual({ table: 'leave_requests', method: 'eq', args: ['id', 'r1'] });
  });

  it('loads approved absence rows with the rider name flattened', async () => {
    tableResults.leave_requests = {
      data: [{
        id: 'r1', employee_id: 'e1', leave_type_id: 't1', status: 'approved',
        start_date: '2026-12-01', end_date: '2026-12-10', returned_on: null,
        is_travel: true, exit_reentry_visa_no: 'V1', exit_reentry_visa_expiry: '2027-01-01',
        return_note: null, employees: { name: 'سعيد' },
      }],
      error: null,
    };

    const rows = await leaveService.getApprovedAbsenceRequests('2026-12-08');

    expect(rows).toEqual([expect.objectContaining({
      id: 'r1', employee_name: 'سعيد', is_travel: true, exit_reentry_visa_expiry: '2027-01-01',
    })]);
    expect(queryCalls).toContainEqual({ table: 'leave_requests', method: 'eq', args: ['status', 'approved'] });
    expect(queryCalls).toContainEqual({ table: 'leave_requests', method: 'eq', args: ['employees.status', 'active'] });
    expect(queryCalls).toContainEqual({ table: 'leave_requests', method: 'lte', args: ['start_date', '2027-01-07'] });
    expect(queryCalls).toContainEqual({
      table: 'leave_requests', method: 'or', args: ['returned_on.is.null,end_date.gte.2026-11-08'],
    });
  });

  it('sends the travel fields when creating a request', async () => {
    tableResults.leave_requests = { data: null, error: null };
    await leaveService.createRequest({
      employee_id: 'e1', leave_type_id: 't1', start_date: '2026-12-01', end_date: '2026-12-10',
      calendar_days: 10, holiday_extension_days: 0, deducted_days: 10,
      is_travel: true, exit_reentry_visa_no: ' V-7 ', exit_reentry_visa_expiry: '2027-01-01',
    });
    const insert = queryCalls.find((c) => c.table === 'leave_requests' && c.method === 'insert');
    expect(insert?.args[0]).toMatchObject({
      is_travel: true, exit_reentry_visa_no: 'V-7', exit_reentry_visa_expiry: '2027-01-01',
    });
  });
});
