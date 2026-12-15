import { beforeEach, describe, expect, it, vi } from 'vitest';

const { fromMock, rpcMock } = vi.hoisted(() => ({ fromMock: vi.fn(), rpcMock: vi.fn() }));

vi.mock('@services/supabase/client', () => ({ supabase: { from: fromMock, rpc: rpcMock } }));

import { letterService, type LetterDraftInput } from './letterService';

type Chain = Record<string, ReturnType<typeof vi.fn>> & PromiseLike<unknown>;

/** A thenable query-builder mock that records every call. */
function chain(result: unknown): Chain {
  const p = Promise.resolve(result) as unknown as Chain;
  for (const method of ['select', 'insert', 'update', 'delete', 'eq', 'is', 'or', 'gte', 'lte', 'order', 'range', 'limit', 'in']) {
    p[method] = vi.fn().mockReturnValue(p);
  }
  p.single = vi.fn().mockResolvedValue(result);
  p.maybeSingle = vi.fn().mockResolvedValue(result);
  return p;
}

const draft: LetterDraftInput = {
  template_key: 'blank',
  employee_id: null,
  letter_date: '2026-12-08',
  recipient: 'جهة',
  salutation: 'تحية',
  subject: 'موضوع',
  body: 'نص',
  fields: {},
  letterhead: { managerName: 'م', managerTitle: 'مدير', stampPath: null, signaturePath: null },
  source_letter_id: null,
};

const row = { id: 'l1', letter_number: '2026/0001', ...draft, status: 'active', printed_at: null };

describe('letterService', () => {
  beforeEach(() => vi.clearAllMocks());

  it('creates a printed letter with printed_at and never sends a number', async () => {
    const query = chain({ data: row, error: null });
    fromMock.mockReturnValue(query);
    await letterService.create(draft, { printed: true });
    const payload = query.insert.mock.calls[0][0];
    expect(payload.printed_at).toEqual(expect.any(String));
    expect(payload).not.toHaveProperty('letter_number');
  });

  it('creates a saved-only letter without printed_at', async () => {
    const query = chain({ data: row, error: null });
    fromMock.mockReturnValue(query);
    await letterService.create(draft, { printed: false });
    expect(query.insert.mock.calls[0][0].printed_at).toBeNull();
  });

  it('marks printed only while still unprinted', async () => {
    const query = chain({ data: row, error: null });
    fromMock.mockReturnValue(query);
    await letterService.markPrinted('l1');
    expect(query.update).toHaveBeenCalledWith({ printed_at: expect.any(String) });
    expect(query.is).toHaveBeenCalledWith('printed_at', null);
    expect(query.eq).toHaveBeenCalledWith('id', 'l1');
  });

  it('cancels by status, never by delete, and checks a row was updated', async () => {
    const query = chain({ data: [{ id: 'l1' }], error: null });
    fromMock.mockReturnValue(query);
    await letterService.cancel('l1');
    expect(query.update).toHaveBeenCalledWith({ status: 'cancelled' });
    expect(query.select).toHaveBeenCalledWith('id');
    expect(query.delete).not.toHaveBeenCalled();
  });

  it('treats a cancel that updated nothing as refused', async () => {
    fromMock.mockReturnValue(chain({ data: [], error: null }));
    await expect(letterService.cancel('l1')).rejects.toThrow('letter_not_cancelled');
  });

  it('restores a cancelled letter back to active and checks a row was updated', async () => {
    const query = chain({ data: [{ id: 'l1' }], error: null });
    fromMock.mockReturnValue(query);
    await letterService.restore('l1');
    expect(query.update).toHaveBeenCalledWith({ status: 'active' });
    expect(query.eq).toHaveBeenCalledWith('id', 'l1');
    expect(query.eq).toHaveBeenCalledWith('status', 'cancelled');
    expect(query.select).toHaveBeenCalledWith('id');
  });

  it('treats a restore that updated nothing as refused', async () => {
    fromMock.mockReturnValue(chain({ data: [], error: null }));
    await expect(letterService.restore('l1')).rejects.toThrow('letter_not_restored');
  });

  it('deletes a letter for good and checks a row was removed', async () => {
    const query = chain({ data: [{ id: 'l1' }], error: null });
    fromMock.mockReturnValue(query);
    await letterService.remove('l1');
    expect(query.delete).toHaveBeenCalled();
    expect(query.eq).toHaveBeenCalledWith('id', 'l1');
    expect(query.select).toHaveBeenCalledWith('id');
  });

  it('treats a delete that removed nothing as refused', async () => {
    fromMock.mockReturnValue(chain({ data: [], error: null }));
    await expect(letterService.remove('l1')).rejects.toThrow('letter_not_deleted');
  });

  it('pages and filters the saved list', async () => {
    const query = chain({ data: [row], error: null, count: 1 });
    fromMock.mockReturnValue(query);
    const result = await letterService.list({
      templateKey: 'leave_start',
      status: 'active',
      from: '2026-01-01',
      to: '2026-12-31',
      search: 'محمد%',
      page: 3,
      pageSize: 20,
    });
    expect(query.eq).toHaveBeenCalledWith('template_key', 'leave_start');
    expect(query.eq).toHaveBeenCalledWith('status', 'active');
    expect(query.gte).toHaveBeenCalledWith('letter_date', '2026-01-01');
    expect(query.lte).toHaveBeenCalledWith('letter_date', '2026-12-31');
    expect(query.range).toHaveBeenCalledWith(40, 59);
    const orFilter: string = query.or.mock.calls[0][0];
    expect(orFilter).toContain('letter_number.ilike.');
    expect(orFilter).toContain('created_by_name.ilike.');
    expect(orFilter).not.toContain('محمد%%');
    expect(result).toMatchObject({ rows: [row], total: 1 });
  });

  it('calls stamp approval RPCs with exact parameter names', async () => {
    rpcMock.mockResolvedValueOnce({ data: [{ id: 'm1', name: 'مدير' }], error: null });
    expect(await letterService.listApprovers()).toEqual([{ id: 'm1', name: 'مدير' }]);
    expect(rpcMock).toHaveBeenCalledWith('list_letter_approvers');

    rpcMock.mockResolvedValueOnce({ data: { ...row, stamp_status: 'pending' }, error: null });
    expect((await letterService.requestStamp('l1', 'm1', 'عاجل')).stamp_status).toBe('pending');
    expect(rpcMock).toHaveBeenCalledWith('request_letter_stamp', {
      p_letter_id: 'l1',
      p_approver_id: 'm1',
      p_note: 'عاجل',
    });

    rpcMock.mockResolvedValueOnce({ data: { ...row, stamp_status: 'none' }, error: null });
    expect((await letterService.cancelStampRequest('l1')).stamp_status).toBe('none');
    expect(rpcMock).toHaveBeenCalledWith('cancel_letter_stamp_request', { p_letter_id: 'l1' });

    rpcMock.mockResolvedValueOnce({ data: { ...row, stamp_status: 'approved' }, error: null });
    expect((await letterService.approveStamp('l1')).stamp_status).toBe('approved');
    expect(rpcMock).toHaveBeenCalledWith('approve_letter_stamp', { p_letter_id: 'l1' });

    rpcMock.mockResolvedValueOnce({ data: { ...row, stamp_status: 'rejected' }, error: null });
    expect((await letterService.rejectStamp('l1', 'خطأ في المبلغ')).stamp_status).toBe('rejected');
    expect(rpcMock).toHaveBeenCalledWith('reject_letter_stamp', { p_letter_id: 'l1', p_reason: 'خطأ في المبلغ' });
  });

  it('throws a service error when the insert fails', async () => {
    fromMock.mockReturnValue(chain({ data: null, error: { message: 'denied', code: '42501' } }));
    await expect(letterService.create(draft, { printed: true })).rejects.toBeTruthy();
  });

  it('builds employee autofill from the employee, open vehicle assignment and latest approved leave', async () => {
    fromMock.mockImplementation((table: string) => {
      if (table === 'employees') {
        return chain({
          data: { name: 'محمد', name_en: null, national_id: '24', nationality: null, job_title: 'مندوب', phone: '05', email: null, join_date: null },
          error: null,
        });
      }
      if (table === 'vehicle_assignments') return chain({ data: [{ vehicles: { plate_number: 'أ ب ج 123' } }], error: null });
      if (table === 'leave_requests') return chain({ data: [{ start_date: '2026-11-01', end_date: '2026-11-20' }], error: null });
      throw new Error(`unexpected table ${table}`);
    });
    const autofill = await letterService.getEmployeeAutofill('e1');
    expect(autofill.employee).toEqual({ name: 'محمد', idNumber: '24', jobTitle: 'مندوب', phone: '05' });
    expect(autofill.plate).toBe('أ ب ج 123');
    expect(autofill.latestApprovedLeave).toEqual({ start: '2026-11-01', end: '2026-11-20' });
  });
});
