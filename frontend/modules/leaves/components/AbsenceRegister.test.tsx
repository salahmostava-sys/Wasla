import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { AbsenceRequest } from '@shared/lib/leaveAbsence';
import { AbsenceRegister } from './AbsenceRegister';

const base: AbsenceRequest = {
  id: 'r-on',
  employee_id: 'e1',
  employee_name: 'في إجازته',
  status: 'approved',
  start_date: '2026-12-01',
  end_date: '2026-12-10',
  returned_on: null,
  is_travel: true,
  exit_reentry_visa_expiry: '2027-01-01',
};
const lateRow: AbsenceRequest = { ...base, id: 'r-late', employee_id: 'e2', employee_name: 'المتأخر', end_date: '2026-12-03', is_travel: false };
const earlyRow: AbsenceRequest = { ...base, id: 'r-early', employee_id: 'e3', employee_name: 'رجع بدري', end_date: '2026-12-12', returned_on: '2026-12-05', is_travel: false };

describe('AbsenceRegister', () => {
  const renderRegister = () =>
    render(
      <AbsenceRegister
        requests={[base, lateRow, earlyRow]}
        today="2026-12-08"
        leaveTypeNames={new Map()}
        canRecord
        onRecordReturn={vi.fn()}
        onEditTravel={vi.fn()}
      />,
    );

  it('filters to late riders with the chip', () => {
    renderRegister();
    fireEvent.click(screen.getByRole('button', { name: 'متأخرون' }));
    expect(screen.getByText('المتأخر')).toBeInTheDocument();
    expect(screen.queryByText('في إجازته')).not.toBeInTheDocument();
  });

  it('shows expected and actual return, early returns and travel', () => {
    renderRegister();
    expect(screen.getByText('2026-12-11')).toBeInTheDocument();
    expect(screen.getByText('رجع مبكراً')).toBeInTheDocument();
    expect(screen.getByText('خروج وعودة')).toBeInTheDocument();
  });
});
