/**
 * UNIT — "an employee with data in the month is not removed from anything".
 *
 * The umbrella rule, checked against every month-scoped predicate at once so
 * the screens cannot drift apart again: recording an escape (هروب) mid-month
 * must never erase the employee from the month whose data they produced —
 * not from orders, not from salaries, not from fuel, not from attendance, not
 * from the employees list.
 *
 * The one thing it deliberately does NOT override is the inventory job-title
 * rule: warehouse staff are hidden from rider screens because they are not
 * riders, which has nothing to do with which month is on screen.
 */
import { describe, expect, it } from 'vitest';
import {
  hasRecordedMonthActivity,
  isAttendanceRosterVisibleInMonth,
  isEmployeeRetainedForMonth,
  isEmployeeVisibleForOrdersMonth,
  isEmployeeVisibleForSalaryMonth,
  isEmployeeVisibleInMonth,
  type EmployeeLike,
} from './employeeVisibility';

const MONTH_START = '2026-05-01';

/** A rider whose escape was recorded on the 14th of the displayed month. */
const escapedMidMonth: EmployeeLike = {
  id: 'emp-1',
  status: 'ended',
  sponsorship_status: 'absconded',
  probation_end_date: '2026-05-14',
  job_title: 'مندوب توصيل',
};

const hasData = new Set(['emp-1']);
const noData = new Set(['emp-99']);

/**
 * Each entry answers "is this employee kept on this screen for this month?"
 * using the predicate that screen actually calls.
 */
const SCREENS: { name: string; keeps: (e: EmployeeLike, ids: ReadonlySet<string>) => boolean }[] = [
  { name: 'employees list / fuel', keeps: isEmployeeVisibleInMonth },
  { name: 'monthly retention', keeps: isEmployeeRetainedForMonth },
  { name: 'orders', keeps: isEmployeeVisibleForOrdersMonth },
  { name: 'salaries', keeps: (e, ids) => isEmployeeVisibleForSalaryMonth(e, MONTH_START, ids) },
  { name: 'attendance', keeps: (e, ids) => isAttendanceRosterVisibleInMonth(e, MONTH_START, ids) },
];

describe('UNIT: a mid-month escape with data in that month', () => {
  it.each(SCREENS)('is kept on the $name screen', ({ keeps }) => {
    expect(keeps(escapedMidMonth, hasData)).toBe(true);
  });

  it.each(SCREENS)('is kept on $name even with no exit date recorded', ({ keeps }) => {
    const noExitDate: EmployeeLike = { ...escapedMidMonth, probation_end_date: null };

    expect(keeps(noExitDate, hasData)).toBe(true);
  });

  it.each(SCREENS)('is kept on $name even after the record is set to inactive', ({ keeps }) => {
    const inactive: EmployeeLike = { ...escapedMidMonth, status: 'inactive' };

    expect(keeps(inactive, hasData)).toBe(true);
  });

  it.each(SCREENS)('is kept on $name when the service was terminated instead', ({ keeps }) => {
    const terminated: EmployeeLike = { ...escapedMidMonth, sponsorship_status: 'terminated' };

    expect(keeps(terminated, hasData)).toBe(true);
  });
});

describe('UNIT: an escape with no data in the displayed month', () => {
  it.each(SCREENS)('is still hidden from $name', ({ keeps }) => {
    // Escaped before this month and produced nothing in it — the previous
    // behaviour is unchanged for them.
    const escapedEarlier: EmployeeLike = { ...escapedMidMonth, probation_end_date: '2026-04-02' };

    expect(keeps(escapedEarlier, noData)).toBe(false);
  });
});

describe('UNIT: the rule does not override the inventory job-title rule', () => {
  const warehouseStaff: EmployeeLike = {
    id: 'emp-1',
    status: 'active',
    sponsorship_status: 'active',
    job_title: 'أمين مستودع',
  };

  it.each(SCREENS)('keeps warehouse staff out of $name even with month data', ({ keeps }) => {
    expect(keeps(warehouseStaff, hasData)).toBe(false);
  });
});

describe('UNIT: hasRecordedMonthActivity', () => {
  it('is true when the employee appears in the month activity set', () => {
    expect(hasRecordedMonthActivity({ id: 'emp-1' }, hasData)).toBe(true);
  });

  it('is false for an employee the set does not mention', () => {
    expect(hasRecordedMonthActivity({ id: 'emp-1' }, noData)).toBe(false);
  });

  it('treats a not-yet-loaded set as no evidence rather than as absence', () => {
    // undefined means the query has not resolved. Callers fall back to their
    // normal hiding rules instead of assuming the employee is inactive.
    expect(hasRecordedMonthActivity({ id: 'emp-1' }, undefined)).toBe(false);
    expect(hasRecordedMonthActivity({ id: 'emp-1' }, null)).toBe(false);
  });
});

describe('UNIT: active employees are unaffected by the change', () => {
  const activeRider: EmployeeLike = {
    id: 'emp-1',
    status: 'active',
    sponsorship_status: 'active',
    job_title: 'مندوب توصيل',
  };

  it.each(SCREENS)('keeps an active rider on $name with no data yet', ({ keeps }) => {
    expect(keeps(activeRider, new Set())).toBe(true);
  });
});
