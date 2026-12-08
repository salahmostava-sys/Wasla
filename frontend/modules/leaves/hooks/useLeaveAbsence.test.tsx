import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { createQueryClientWrapper } from '@shared/test/authedQuerySetup';
import type { AbsenceRequest } from '@shared/lib/leaveAbsence';

const { getApprovedAbsenceRequests, getAttendanceForEmployees, getActiveEmployeesCount } = vi.hoisted(() => ({
  getApprovedAbsenceRequests: vi.fn(),
  getAttendanceForEmployees: vi.fn(),
  getActiveEmployeesCount: vi.fn(),
}));

vi.mock('@services/leaveService', () => ({ leaveService: { getApprovedAbsenceRequests } }));
vi.mock('@services/attendanceService', () => ({
  default: { getAttendanceForEmployees, getActiveEmployeesCount },
}));
vi.mock('@shared/hooks/useAuthQueryGate', () => ({
  authQueryUserId: () => 'user-1',
  useAuthQueryGate: () => ({ enabled: true, userId: 'user-1' }),
}));
vi.mock('@shared/lib/formatters', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@shared/lib/formatters')>()),
  todayISO: () => '2026-12-08',
}));

import { useLeaveAbsence } from './useLeaveAbsence';

const request = (overrides: Partial<AbsenceRequest>): AbsenceRequest => ({
  id: 'r1',
  employee_id: 'e1',
  employee_name: 'سعيد',
  status: 'approved',
  start_date: '2026-11-20',
  end_date: '2026-12-03',
  returned_on: null,
  is_travel: false,
  exit_reentry_visa_expiry: null,
  ...overrides,
});

describe('useLeaveAbsence', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getActiveEmployeesCount.mockResolvedValue(38);
  });

  it('derives the summary, follow-ups and attendance hints for late riders', async () => {
    getApprovedAbsenceRequests.mockResolvedValue([
      request({}),
      request({ id: 'r2', employee_id: 'e2', start_date: '2026-12-06', end_date: '2026-12-12' }),
    ]);
    getAttendanceForEmployees.mockResolvedValue([{ employee_id: 'e1', date: '2026-12-06', status: 'present' }]);

    const { result } = renderHook(() => useLeaveAbsence(), { wrapper: createQueryClientWrapper() });

    await waitFor(() => expect(result.current.hintsByRequest.get('r1')).toBe('2026-12-06'));
    expect(getApprovedAbsenceRequests).toHaveBeenCalledWith('2026-12-08');
    // Only the late rider is checked, from their expected return to today.
    expect(getAttendanceForEmployees).toHaveBeenCalledWith(['e1'], '2026-12-04', '2026-12-08');
    expect(result.current.summary).toEqual({ awayNow: 2, late: 1, returningSoon: 1, travellingAbroad: 0 });
    expect(result.current.followUps.map((f) => f.kind)).toEqual(['late', 'returning_soon']);
    await waitFor(() => expect(result.current.activeRiders).toBe(38));
  });

  it('does not query attendance when nobody is due or late', async () => {
    getApprovedAbsenceRequests.mockResolvedValue([request({ end_date: '2026-12-20' })]);

    const { result } = renderHook(() => useLeaveAbsence(), { wrapper: createQueryClientWrapper() });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(getAttendanceForEmployees).not.toHaveBeenCalled();
    expect(result.current.hintsByRequest.size).toBe(0);
  });
});
