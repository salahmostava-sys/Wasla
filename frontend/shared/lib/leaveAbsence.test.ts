import { describe, expect, it } from 'vitest';
import {
  absenceState,
  buildFollowUps,
  daysLate,
  daysUntilReturn,
  expectedReturnDate,
  findAttendanceReturnHint,
  isAwayNow,
  isDepartingSoon,
  isReturningSoon,
  isVisaWarning,
  matchesRegisterFilter,
  primaryAbsence,
  summarizeAbsence,
  type AbsenceRequest,
} from './leaveAbsence';

const TODAY = '2026-12-08';

let seq = 0;
function req(overrides: Partial<AbsenceRequest> = {}): AbsenceRequest {
  seq += 1;
  return {
    id: `r${seq}`,
    employee_id: `e${seq}`,
    employee_name: `Rider ${seq}`,
    status: 'approved',
    start_date: '2026-12-01',
    end_date: '2026-12-10',
    returned_on: null,
    is_travel: false,
    exit_reentry_visa_expiry: null,
    ...overrides,
  };
}

describe('expectedReturnDate', () => {
  it('is the day after the last leave day', () => {
    expect(expectedReturnDate('2026-12-10')).toBe('2026-12-11');
  });

  it('rolls over month and year', () => {
    expect(expectedReturnDate('2026-12-31')).toBe('2027-01-01');
  });
});

describe('absenceState', () => {
  it.each(['pending', 'rejected', 'cancelled'] as const)('ignores %s requests', (status) => {
    expect(absenceState(req({ status }), TODAY)).toBeNull();
  });

  it('is upcoming before the leave starts', () => {
    expect(absenceState(req({ start_date: '2026-12-09' }), TODAY)).toBe('upcoming');
  });

  it('is on_leave on the last leave day', () => {
    expect(absenceState(req(), '2026-12-10')).toBe('on_leave');
  });

  it('is due_today on the expected return day, not late', () => {
    const r = req();
    expect(absenceState(r, '2026-12-11')).toBe('due_today');
    expect(daysLate(r, '2026-12-11')).toBe(0);
  });

  it('is late from the day after the expected return', () => {
    const r = req();
    expect(absenceState(r, '2026-12-12')).toBe('late');
    expect(daysLate(r, '2026-12-12')).toBe(1);
  });

  it('is returned after an early return', () => {
    expect(absenceState(req({ returned_on: '2026-12-05' }), TODAY)).toBe('returned');
  });

  it('does not count a return dated after today', () => {
    expect(absenceState(req({ returned_on: '2026-12-09' }), TODAY)).toBe('on_leave');
  });
});

describe('isAwayNow', () => {
  it('covers on_leave, due_today and late only', () => {
    expect(['on_leave', 'due_today', 'late'].every((s) => isAwayNow(s as never))).toBe(true);
    expect(isAwayNow('upcoming')).toBe(false);
    expect(isAwayNow('returned')).toBe(false);
    expect(isAwayNow(null)).toBe(false);
  });
});

describe('isReturningSoon', () => {
  it('includes a return exactly 7 days away', () => {
    const r = req({ end_date: '2026-12-14' });
    expect(daysUntilReturn(r, TODAY)).toBe(7);
    expect(isReturningSoon(r, TODAY)).toBe(true);
  });

  it('excludes a return 8 days away', () => {
    expect(isReturningSoon(req({ end_date: '2026-12-15' }), TODAY)).toBe(false);
  });

  it('includes a rider due today', () => {
    expect(isReturningSoon(req({ end_date: '2026-12-07' }), TODAY)).toBe(true);
  });

  it('excludes a late rider', () => {
    expect(isReturningSoon(req({ end_date: '2026-12-05' }), TODAY)).toBe(false);
  });
});

describe('isDepartingSoon', () => {
  it('includes a start 7 days away and excludes 8', () => {
    expect(isDepartingSoon(req({ start_date: '2026-12-15', end_date: '2026-12-20' }), TODAY)).toBe(true);
    expect(isDepartingSoon(req({ start_date: '2026-12-16', end_date: '2026-12-20' }), TODAY)).toBe(false);
  });
});

describe('isVisaWarning', () => {
  const traveller = (overrides: Partial<AbsenceRequest> = {}) =>
    req({ is_travel: true, end_date: '2027-01-20', exit_reentry_visa_expiry: '2026-12-22', ...overrides });

  it('warns 14 days before expiry', () => {
    expect(isVisaWarning(traveller(), TODAY)).toBe(true);
  });

  it('does not warn 15 days before expiry', () => {
    expect(isVisaWarning(traveller({ exit_reentry_visa_expiry: '2026-12-23' }), TODAY)).toBe(false);
  });

  it('warns for an expired visa', () => {
    expect(isVisaWarning(traveller({ exit_reentry_visa_expiry: '2026-12-01' }), TODAY)).toBe(true);
  });

  it('ignores non-travellers, returned riders and upcoming trips', () => {
    expect(isVisaWarning(traveller({ is_travel: false }), TODAY)).toBe(false);
    expect(isVisaWarning(traveller({ returned_on: '2026-12-07' }), TODAY)).toBe(false);
    expect(isVisaWarning(traveller({ start_date: '2026-12-09' }), TODAY)).toBe(false);
  });
});

describe('primaryAbsence', () => {
  it('picks the most urgent state for one rider', () => {
    const late = req({ employee_id: 'same', start_date: '2026-11-20', end_date: '2026-11-25' });
    const returned = req({ employee_id: 'same', start_date: '2026-10-01', end_date: '2026-10-05', returned_on: '2026-10-06' });
    const upcoming = req({ employee_id: 'same', start_date: '2026-12-20', end_date: '2026-12-25' });
    expect(primaryAbsence([returned, upcoming, late], TODAY)).toEqual({ request: late, state: 'late' });
  });

  it('is null when nothing is approved', () => {
    expect(primaryAbsence([req({ status: 'pending' })], TODAY)).toBeNull();
  });
});

describe('summarizeAbsence', () => {
  it('counts distinct riders, not requests', () => {
    const a = req({ employee_id: 'same', start_date: '2026-12-01', end_date: '2026-12-04' });
    const b = req({ employee_id: 'same', start_date: '2026-12-05', end_date: '2026-12-10' });
    expect(summarizeAbsence([a, b], TODAY).awayNow).toBe(1);
  });

  it('counts a late rider as away and late, and travellers only while away', () => {
    const late = req({ end_date: '2026-12-05' });
    const abroad = req({ is_travel: true });
    const upcomingTraveller = req({ is_travel: true, start_date: '2026-12-20', end_date: '2026-12-25' });
    const pending = req({ status: 'pending' });
    expect(summarizeAbsence([late, abroad, upcomingTraveller, pending], TODAY)).toEqual({
      awayNow: 2,
      late: 1,
      returningSoon: 1, // the traveller is back on 2026-12-11
      travellingAbroad: 1,
    });
  });
});

describe('buildFollowUps', () => {
  it('orders late (most days first), due today, returning soon, departing soon', () => {
    const late1 = req({ end_date: '2026-12-05' });
    const late3 = req({ end_date: '2026-12-03' });
    const due = req({ end_date: '2026-12-07' });
    const soon5 = req({ end_date: '2026-12-12' });
    const soon2 = req({ end_date: '2026-12-09' });
    const departs = req({ start_date: '2026-12-11', end_date: '2026-12-20' });
    const pending = req({ status: 'pending', end_date: '2026-12-01' });

    const items = buildFollowUps([soon5, departs, late1, pending, due, soon2, late3], TODAY);

    expect(items.map((i) => [i.request.id, i.kind, i.days])).toEqual([
      [late3.id, 'late', 4],
      [late1.id, 'late', 2],
      [due.id, 'due_today', 0],
      [soon2.id, 'returning_soon', 2],
      [soon5.id, 'returning_soon', 5],
      [departs.id, 'departing_soon', 3],
    ]);
  });
});

describe('matchesRegisterFilter', () => {
  it('maps filter chips to states', () => {
    expect(matchesRegisterFilter('due_today', 'on_leave')).toBe(true);
    expect(matchesRegisterFilter('on_leave', 'on_leave')).toBe(true);
    expect(matchesRegisterFilter('late', 'on_leave')).toBe(false);
    expect(matchesRegisterFilter('returned', 'ended')).toBe(true);
    expect(matchesRegisterFilter('late', 'ended')).toBe(false);
    expect(matchesRegisterFilter('upcoming', 'upcoming')).toBe(true);
    expect(matchesRegisterFilter('late', 'late')).toBe(true);
    expect(matchesRegisterFilter('upcoming', 'all')).toBe(true);
    expect(matchesRegisterFilter(null, 'all')).toBe(false);
  });
});

describe('findAttendanceReturnHint', () => {
  const r = () => req({ employee_id: 'e-hint', end_date: '2026-12-05' });

  it('returns the first present day on or after the expected return', () => {
    const marks = [
      { employee_id: 'e-hint', date: '2026-12-04', status: 'present' },
      { employee_id: 'e-hint', date: '2026-12-06', status: 'leave' },
      { employee_id: 'e-hint', date: '2026-12-07', status: 'present' },
    ];
    expect(findAttendanceReturnHint(r(), marks, TODAY)).toBe('2026-12-07');
  });

  it('counts a late check-in as present', () => {
    const marks = [{ employee_id: 'e-hint', date: '2026-12-06', status: 'late' }];
    expect(findAttendanceReturnHint(r(), marks, TODAY)).toBe('2026-12-06');
  });

  it("ignores other riders' attendance", () => {
    const marks = [{ employee_id: 'someone-else', date: '2026-12-07', status: 'present' }];
    expect(findAttendanceReturnHint(r(), marks, TODAY)).toBeNull();
  });

  it('gives no hint once the return is recorded', () => {
    const marks = [{ employee_id: 'e-hint', date: '2026-12-07', status: 'present' }];
    expect(findAttendanceReturnHint({ ...r(), returned_on: '2026-12-07' }, marks, TODAY)).toBeNull();
  });
});
