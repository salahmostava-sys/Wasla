import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SalaryPaymentMethodCell } from './SalaryPaymentMethodCell';

describe('SalaryPaymentMethodCell', () => {
  it('renders a compact cash-only badge with a residency hint', () => {
    render(
      <SalaryPaymentMethodCell
        method="cash"
        eligibility={{
          kind: 'cash_only',
          reason: 'cash_only',
          bankAllowed: false,
          cashAllowed: true,
          payrollReferenceDate: '2026-03-31',
          cashOnlyFrom: '2026-03-01',
        }}
        saving={false}
        isRTL
        onChange={vi.fn()}
      />,
    );

    const trigger = screen.getByRole('button');
    expect(trigger).toHaveClass('h-8', 'w-[104px]');
    expect(trigger).toHaveAttribute('aria-label', expect.stringContaining('الإقامة'));
    expect(screen.getAllByText('كاش')).not.toHaveLength(0);
  });
});
