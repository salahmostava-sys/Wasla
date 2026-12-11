import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryBuilder, type MockQueryResult } from '@shared/test/mocks/supabaseClientMock';

const { state, fromMock } = vi.hoisted(() => {
  const stateLocal: { result: MockQueryResult; calls: [string, unknown[]][] } = { result: { data: null, error: null }, calls: [] };
  return {
    state: stateLocal,
    fromMock: vi.fn(() => createQueryBuilder(stateLocal.result, (method, args) => stateLocal.calls.push([method, args]))),
  };
});

vi.mock('@services/supabase/client', () => ({ supabase: { from: fromMock } }));

import { RESIDENCY_FINE_DESCRIPTION, residencyFineService } from './residencyFineService';

const input = { employeeId: 'emp-1', amount: 500, renewalDate: '2026-10-12', applyMonth: '2026-10', note: '' };
const inserted = () => state.calls.find(([method]) => method === 'insert')?.[1][0] as Record<string, unknown>;

describe('residencyFineService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.result = { data: null, error: null };
    state.calls = [];
  });

  it('lists only residency fines, newest month first', async () => {
    state.result = { data: [{ id: 'f1' }], error: null };
    await expect(residencyFineService.list()).resolves.toEqual([{ id: 'f1' }]);
    expect(fromMock).toHaveBeenCalledWith('external_deductions');
    expect(state.calls).toContainEqual(['eq', ['type', 'fine']]);
    expect(state.calls).toContainEqual(['eq', ['violation_description', RESIDENCY_FINE_DESCRIPTION]]);
    expect(state.calls).toContainEqual(['order', ['apply_month', { ascending: false }]]);
  });

  it('lists nothing when the query returns no rows', async () => {
    await expect(residencyFineService.list()).resolves.toEqual([]);
  });

  it('records an approved unpaid fine for the chosen payroll month', async () => {
    await residencyFineService.create({ ...input, note: '  late renewal  ' });
    expect(inserted()).toMatchObject({
      employee_id: 'emp-1',
      amount: 500,
      type: 'fine',
      apply_month: '2026-10',
      incident_date: '2026-10-12',
      violation_description: RESIDENCY_FINE_DESCRIPTION,
      payroll_note: `${RESIDENCY_FINE_DESCRIPTION}: late renewal`,
      note: 'late renewal',
      payment_status: 'unpaid',
      approval_status: 'approved',
    });
  });

  it('leaves the note empty and the payslip line plain without a note', async () => {
    await residencyFineService.create({ ...input, note: '   ' });
    expect(inserted()).toMatchObject({ payroll_note: RESIDENCY_FINE_DESCRIPTION, note: null });
  });

  it('submits one approved deduction per unique fine and uses a stable conflict key on retry', async () => {
    const existing = { employee_id: input.employeeId, incident_date: input.renewalDate, apply_month: input.applyMonth, amount: input.amount };
    const next = { ...input, amount: 750 };
    fromMock.mockImplementationOnce(() => createQueryBuilder({ data: [existing], error: null }));
    state.result = { data: [{ id: 'new-fine' }], error: null };

    await expect(residencyFineService.importMany([input, next, next])).resolves.toBe(1);
    const first = state.calls.find(([method]) => method === 'upsert');
    expect(first).toEqual(['upsert', [[expect.objectContaining({
      id: expect.any(String), amount: 750, approval_status: 'approved', apply_month: '2026-10',
    })], { onConflict: 'id', ignoreDuplicates: true }]]);

    fromMock.mockImplementationOnce(() => createQueryBuilder({ data: [existing], error: null }));
    await residencyFineService.importMany([next]);
    expect(state.calls.filter(([method]) => method === 'upsert').at(-1)).toEqual(first);
  });

  it('deletes only a residency fine row', async () => {
    await residencyFineService.remove('f1');
    expect(state.calls).toContainEqual(['delete', []]);
    expect(state.calls).toContainEqual(['eq', ['id', 'f1']]);
    expect(state.calls).toContainEqual(['eq', ['violation_description', RESIDENCY_FINE_DESCRIPTION]]);
  });

  it.each([
    ['list', () => residencyFineService.list()],
    ['create', () => residencyFineService.create(input)],
    ['remove', () => residencyFineService.remove('f1')],
  ])('surfaces a database error from %s', async (_name, call) => {
    state.result = { data: null, error: { message: 'permission denied', code: '42501' } };
    await expect(call()).rejects.toThrow();
  });
});
