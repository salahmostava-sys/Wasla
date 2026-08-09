/**
 * UNIT — who keeps a row on the orders page for a given month.
 *
 * Pure predicate, no React and no data fetching.
 *
 * The rule the business asked for: a rider who has orders in the displayed
 * month keeps their row no matter what their status is now. Marking an escape
 * (هروب) mid-month used to hide the rider from the whole month, taking the days
 * they had actually worked with them. Riders with no orders in the month are
 * still hidden exactly as before.
 *
 * `activeEmployeeIdsInMonth` is the orders-only set (`orderEmployeeIds` from
 * employeeActivityService), so "activity" here means orders — not attendance,
 * not shifts, not the existence of a salary record.
 */
import { describe, expect, it } from 'vitest';
import {
  filterEmployeesForOrdersMonth,
  isEmployeeVisibleForOrdersMonth,
  type EmployeeLike,
} from './employeeVisibility';

const rider = (over: Partial<EmployeeLike> = {}): EmployeeLike => ({
  id: 'emp-1',
  status: 'active',
  sponsorship_status: 'active',
  job_title: 'مندوب توصيل',
  ...over,
});

const withOrders = new Set(['emp-1']);
const someoneElsesOrders = new Set(['emp-99']);

describe('UNIT: a mid-month escape keeps its orders', () => {
  it('keeps an absconded rider who has orders in the month', () => {
    expect(
      isEmployeeVisibleForOrdersMonth(rider({ sponsorship_status: 'absconded' }), withOrders),
    ).toBe(true);
  });

  it('keeps a terminated rider who has orders in the month', () => {
    expect(
      isEmployeeVisibleForOrdersMonth(rider({ sponsorship_status: 'terminated' }), withOrders),
    ).toBe(true);
  });

  it('keeps the rider once the exit date has been filled in too', () => {
    // The employees page records the escape date in probation_end_date, which
    // doubles as the effective exit date. It must not change the orders view.
    expect(
      isEmployeeVisibleForOrdersMonth(
        rider({
          status: 'ended',
          sponsorship_status: 'absconded',
          probation_end_date: '2026-05-14',
        }),
        withOrders,
      ),
    ).toBe(true);
  });

  it('keeps the rider even after the employee record is switched to inactive', () => {
    expect(
      isEmployeeVisibleForOrdersMonth(
        rider({ status: 'inactive', sponsorship_status: 'absconded' }),
        withOrders,
      ),
    ).toBe(true);
  });
});

describe('UNIT: riders with no orders in the month stay hidden', () => {
  it('hides an absconded rider whose orders belong to a different month', () => {
    expect(
      isEmployeeVisibleForOrdersMonth(
        rider({ sponsorship_status: 'absconded' }),
        someoneElsesOrders,
      ),
    ).toBe(false);
  });

  it('hides an absconded rider before the month activity has loaded', () => {
    // undefined means "not fetched yet" — the safe answer is to keep hiding.
    expect(
      isEmployeeVisibleForOrdersMonth(rider({ sponsorship_status: 'absconded' }), undefined),
    ).toBe(false);
  });

  it('hides an absconded rider when the month has no orders at all', () => {
    expect(
      isEmployeeVisibleForOrdersMonth(rider({ sponsorship_status: 'absconded' }), new Set()),
    ).toBe(false);
  });

  it('hides inventory staff who have no orders', () => {
    expect(
      isEmployeeVisibleForOrdersMonth(rider({ job_title: 'أمين مستودع' }), someoneElsesOrders),
    ).toBe(false);
  });
});

describe('UNIT: existing behaviour is untouched for everyone else', () => {
  it('shows an active rider with no orders yet, so orders can be entered for them', () => {
    expect(isEmployeeVisibleForOrdersMonth(rider(), new Set())).toBe(true);
  });

  it('hides a non-active rider who has no orders in the month', () => {
    expect(isEmployeeVisibleForOrdersMonth(rider({ status: 'pending' }), new Set())).toBe(false);
  });

  it('shows a non-active rider who does have orders in the month', () => {
    expect(isEmployeeVisibleForOrdersMonth(rider({ status: 'pending' }), withOrders)).toBe(true);
  });
});

describe('UNIT: filterEmployeesForOrdersMonth', () => {
  it('partitions a mixed roster the way the orders grid needs it', () => {
    const roster: EmployeeLike[] = [
      rider({ id: 'active-no-orders' }),
      rider({ id: 'active-with-orders' }),
      rider({ id: 'escaped-with-orders', status: 'ended', sponsorship_status: 'absconded' }),
      rider({ id: 'escaped-no-orders', status: 'ended', sponsorship_status: 'absconded' }),
      rider({ id: 'warehouse', job_title: 'أمين مستودع' }),
    ];

    const visible = filterEmployeesForOrdersMonth(
      roster,
      new Set(['active-with-orders', 'escaped-with-orders']),
    ).map((e) => e.id);

    expect(visible).toEqual(['active-no-orders', 'active-with-orders', 'escaped-with-orders']);
  });

  it('preserves roster order so the grid does not reshuffle', () => {
    const roster = [rider({ id: 'c' }), rider({ id: 'a' }), rider({ id: 'b' })];

    expect(filterEmployeesForOrdersMonth(roster, new Set()).map((e) => e.id)).toEqual([
      'c',
      'a',
      'b',
    ]);
  });

  it('returns an empty list without throwing on an empty roster', () => {
    expect(filterEmployeesForOrdersMonth([], undefined)).toEqual([]);
  });
});
