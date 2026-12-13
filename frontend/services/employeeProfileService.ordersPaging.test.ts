import { beforeEach, describe, expect, it, vi } from 'vitest';

type OrderRow = { id: string; date: string; orders_count: number; app_id: string; apps: null };

const { rangeCalls, totalRows, orderState } = vi.hoisted(() => ({
  rangeCalls: [] as Array<[number, number]>,
  totalRows: { value: 0 },
  orderState: { error: null as unknown },
}));

function ordersBuilder() {
  let from = 0;
  let to = 0;
  const builder: Record<string, unknown> = {};
  for (const method of ['select', 'eq', 'order', 'limit']) builder[method] = () => builder;
  builder.range = (start: number, end: number) => {
    from = start;
    to = end;
    rangeCalls.push([start, end]);
    return builder;
  };
  builder.then = (resolve: (value: unknown) => unknown) => {
    const count = Math.max(0, Math.min(to, totalRows.value - 1) - from + 1);
    const data: OrderRow[] = Array.from({ length: count }, (_, i) => ({
      id: `do-${from + i}`,
      date: '2026-01-01',
      orders_count: 1,
      app_id: 'app-1',
      apps: null,
    }));
    return Promise.resolve(resolve({ data: orderState.error ? null : data, error: orderState.error }));
  };
  return builder;
}

function emptyBuilder() {
  const builder: Record<string, unknown> = {};
  for (const method of ['select', 'eq', 'order', 'limit']) builder[method] = () => builder;
  builder.then = (resolve: (value: unknown) => unknown) =>
    Promise.resolve(resolve({ data: [], error: null }));
  return builder;
}

vi.mock('@services/supabase/client', () => ({
  supabase: {
    from: (table: string) => (table === 'daily_orders' ? ordersBuilder() : emptyBuilder()),
  },
}));

import { employeeProfileService } from './employeeProfileService';

describe('employeeProfileService.getRelatedData daily_orders paging', () => {
  beforeEach(() => {
    rangeCalls.length = 0;
    orderState.error = null;
  });

  it.each([
    [2000, 2000],
    [2001, 2000],
    [5000, 2000],
    [1500, 1500],
    [0, 0],
  ])('with %i stored rows returns %i and never throws', async (stored, expected) => {
    totalRows.value = stored;

    const result = await employeeProfileService.getRelatedData('emp-1');

    expect(result.dailyOrders).toHaveLength(expected);
  });

  it('stops requesting once the 2000-row limit is reached', async () => {
    totalRows.value = 5000;

    await employeeProfileService.getRelatedData('emp-1');

    expect(rangeCalls).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
  });

  it('surfaces a page error instead of returning partial orders', async () => {
    totalRows.value = 5000;
    orderState.error = { message: 'orders down' };

    await expect(employeeProfileService.getRelatedData('emp-1')).rejects.toBeTruthy();
  });
});
