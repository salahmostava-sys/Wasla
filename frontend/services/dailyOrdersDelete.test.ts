import { beforeEach, describe, expect, it, vi } from 'vitest';

type DeleteResult = { error: unknown; count: number | null };

function makeDeleteBuilder(result: DeleteResult) {
  const p: any = Promise.resolve(result);
  p.delete = vi.fn(() => p);
  p.eq = vi.fn(() => p);
  p.gte = vi.fn(() => p);
  p.lte = vi.fn(() => p);
  return p;
}

const { fromMock } = vi.hoisted(() => ({ fromMock: vi.fn() }));

vi.mock('@services/supabase/client', () => ({
  supabase: { from: fromMock },
}));

import { deleteDailyOrdersInMonth } from './dailyOrdersDelete';

describe('deleteDailyOrdersInMonth', () => {
  beforeEach(() => vi.clearAllMocks());

  it('filters by employee and month bounds', async () => {
    const builder = makeDeleteBuilder({ error: null, count: 4 });
    fromMock.mockReturnValue(builder);

    const result = await deleteDailyOrdersInMonth({ employeeId: 'e1' }, '2026-02', 'x.label');

    expect(result).toBe(4);
    expect(fromMock).toHaveBeenCalledWith('daily_orders');
    expect(builder.delete).toHaveBeenCalledWith({ count: 'exact' });
    expect(builder.eq).toHaveBeenCalledTimes(1);
    expect(builder.eq).toHaveBeenCalledWith('employee_id', 'e1');
    expect(builder.gte).toHaveBeenCalledWith('date', '2026-02-01');
    expect(builder.lte).toHaveBeenCalledWith('date', '2026-02-28');
  });

  it('filters by app and employee', async () => {
    const builder = makeDeleteBuilder({ error: null, count: 1 });
    fromMock.mockReturnValue(builder);

    await deleteDailyOrdersInMonth({ employeeId: 'e1', appId: 'a1' }, '2026-03', 'x.label');

    expect(builder.eq).toHaveBeenCalledWith('employee_id', 'e1');
    expect(builder.eq).toHaveBeenCalledWith('app_id', 'a1');
    expect(builder.eq).toHaveBeenCalledTimes(2);
  });

  it('filters by app only', async () => {
    const builder = makeDeleteBuilder({ error: null, count: 1 });
    fromMock.mockReturnValue(builder);

    await deleteDailyOrdersInMonth({ appId: 'a1' }, '2026-03', 'x.label');

    expect(builder.eq).toHaveBeenCalledTimes(1);
    expect(builder.eq).toHaveBeenCalledWith('app_id', 'a1');
  });

  it('rejects a malformed month before calling Supabase', async () => {
    await expect(deleteDailyOrdersInMonth({ employeeId: 'e1' }, '2026-2', 'x.label')).rejects.toThrow(RangeError);
    expect(fromMock).not.toHaveBeenCalled();
  });

  it('refuses an empty filter before calling Supabase', async () => {
    await expect(deleteDailyOrdersInMonth({}, '2026-02', 'x.label')).rejects.toThrow(/filter/i);
    expect(fromMock).not.toHaveBeenCalled();
  });

  it('maps a Supabase error to a service error carrying the label', async () => {
    fromMock.mockReturnValue(makeDeleteBuilder({ error: new Error('db error'), count: null }));

    await expect(
      deleteDailyOrdersInMonth({ employeeId: 'e1' }, '2026-02', 'bulkDeleteService.test'),
    ).rejects.toThrow('db error');
  });

  it('returns 0 when count is null', async () => {
    fromMock.mockReturnValue(makeDeleteBuilder({ error: null, count: null }));

    expect(await deleteDailyOrdersInMonth({ employeeId: 'e1' }, '2026-02', 'x.label')).toBe(0);
  });

  it('uses the leap-year last day for 2028-02', async () => {
    const builder = makeDeleteBuilder({ error: null, count: 0 });
    fromMock.mockReturnValue(builder);

    await deleteDailyOrdersInMonth({ employeeId: 'e1' }, '2028-02', 'x.label');

    expect(builder.lte).toHaveBeenCalledWith('date', '2028-02-29');
  });
});
