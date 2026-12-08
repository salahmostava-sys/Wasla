import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AbsenceRequest } from '@shared/lib/leaveAbsence';

const query = vi.hoisted(() => ({ data: [] as AbsenceRequest[], isLoading: false }));

vi.mock('@modules/leaves/hooks/useLeaveAbsence', () => ({
  useAbsenceRequestsQuery: () => ({ ...query, today: '2026-12-08' }),
}));

import { EmployeeLeaveStatus } from './EmployeeLeaveStatus';

const base: AbsenceRequest = {
  id: 'r1',
  employee_id: 'e1',
  employee_name: 'سعيد',
  status: 'approved',
  start_date: '2026-11-20',
  end_date: '2026-12-05',
  returned_on: null,
  is_travel: false,
  exit_reentry_visa_expiry: null,
};

describe('EmployeeLeaveStatus', () => {
  beforeEach(() => {
    query.data = [];
  });

  it('shows a late rider with the Arabic dual form', () => {
    // expected back 2026-12-06 → two days late on 2026-12-08
    query.data = [base];
    render(<EmployeeLeaveStatus employeeId="e1" />);
    expect(screen.getByText('متأخر يومين')).toBeInTheDocument();
  });

  it('renders nothing once the return is recorded', () => {
    query.data = [{ ...base, returned_on: '2026-12-06' }];
    const { container } = render(<EmployeeLeaveStatus employeeId="e1" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows an upcoming trip with its start date and the travel marker', () => {
    query.data = [{ ...base, start_date: '2026-12-15', end_date: '2026-12-30', is_travel: true }];
    render(<EmployeeLeaveStatus employeeId="e1" />);
    expect(screen.getByText('إجازة تبدأ 2026-12-15 · مسافر')).toBeInTheDocument();
  });

  it('ignores other riders', () => {
    query.data = [{ ...base, employee_id: 'e2' }];
    const { container } = render(<EmployeeLeaveStatus employeeId="e1" />);
    expect(container).toBeEmptyDOMElement();
  });
});
