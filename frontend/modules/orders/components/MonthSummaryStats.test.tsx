import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MonthSummaryStats } from './MonthSummaryStats';

describe('MonthSummaryStats', () => {
  const defaultProps = {
    loading: false,
    apps: [
      { id: 'app-1', name: 'جاهز', code: 'jahez', work_type: 'orders' as const },
    ],
    appColorsList: [],
    employeesCount: 20,
    grandTotal: 5000,
    targets: { 'app-1': '6000' },
    setTargets: vi.fn(),
    employeeTargets: { 'app-1': '300' },
    setEmployeeTargets: vi.fn(),
    appGrandTotal: () => 5000,
    saveTargets: vi.fn(),
    savingTarget: null,
    canEdit: true,
    isMonthLocked: false,
  };

  it('returns null when loading is true', () => {
    const { container } = render(<MonthSummaryStats {...defaultProps} loading={true} />);
    expect(container.firstChild).toBeNull();
  });

  it('renders grand total and app cards when loaded', () => {
    render(<MonthSummaryStats {...defaultProps} />);

    expect(screen.getAllByText('5,000').length).toBeGreaterThan(0);
    expect(screen.getByText(/20/i)).toBeInTheDocument();
    expect(screen.getByText('جاهز')).toBeInTheDocument();
  });
});
