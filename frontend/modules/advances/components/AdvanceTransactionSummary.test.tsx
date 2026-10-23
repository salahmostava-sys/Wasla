import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { AdvanceTransactionSummary } from './AdvanceTransactionSummary';

describe('AdvanceTransactionSummary', () => {
  it('shows aligned financial totals and marks outstanding debt as destructive', () => {
    render(<AdvanceTransactionSummary totalDebt={4250} totalPaid={500} remaining={3750} />);

    expect(screen.getByText(/4,250\.00/)).toHaveClass('kpi-value', 'text-foreground');
    expect(screen.getByText(/4,250\.00/).closest('[data-summary-tone]')).toHaveAttribute('data-summary-tone', 'info');
    expect(screen.getByText(/500\.00/).closest('[data-summary-tone]')).toHaveAttribute('data-summary-tone', 'success');
    expect(screen.getByText(/3,750\.00/).closest('[data-summary-tone]')).toHaveAttribute('data-summary-tone', 'destructive');
  });

  it('marks a fully settled balance as successful', () => {
    render(<AdvanceTransactionSummary totalDebt={4250} totalPaid={4250} remaining={0} />);

    expect(screen.getByText('0.00 ر.س')).toHaveClass('kpi-value', 'text-foreground');
    expect(screen.getByText('0.00 ر.س').closest('[data-summary-tone]')).toHaveAttribute('data-summary-tone', 'success');
  });
});
