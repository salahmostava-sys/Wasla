import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Advance } from '../types/advance.types';
import { PrintSlip } from './AdvancePrintSlip';

const advances: Advance[] = [{
  id: 'advance-1', employee_id: 'employee-1', amount: 4250, monthly_amount: 500,
  total_installments: 2, disbursement_date: '2026-08-01', first_deduction_month: '2026-09',
  status: 'active', note: null, created_at: '2026-08-01T00:00:00Z',
  advance_installments: [
    { id: 'later', advance_id: 'advance-1', month_year: '2026-10', amount: 500, status: 'pending', deducted_at: null, notes: null },
    { id: 'earlier', advance_id: 'advance-1', month_year: '2026-09', amount: 500, status: 'deducted', deducted_at: '2026-09-28', notes: 'تم الخصم' },
  ],
}];

describe('PrintSlip', () => {
  it('renders installments chronologically with their payment status', () => {
    render(<PrintSlip employeeName="أحمد السالم" nationalId="1234567890" totalDebt={4250} totalPaid={500} remaining={3750} advances={advances} onClose={() => undefined} />);

    const rows = screen.getAllByRole('row').slice(1);
    expect(within(rows[0]).getByText('2026-09')).toBeInTheDocument();
    expect(within(rows[0]).getByText('مخصوم')).toBeInTheDocument();
    expect(within(rows[1]).getByText('2026-10')).toBeInTheDocument();
    expect(within(rows[1]).getByText('معلّق')).toBeInTheDocument();
  });
});
