import { render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { DashboardPerformanceHeader } from './DashboardPerformanceHeader';

vi.mock('@app/providers/LanguageContext', () => ({ useLanguage: () => ({ lang: 'ar' }) }));
vi.mock('@app/providers/TemporalContext', () => ({
  useTemporalContext: () => ({ selectedMonth: '2026-08' }),
}));
vi.mock('@modules/dashboard/components/DashboardHeaderShared', () => ({
  DashboardBreadcrumbTitle: () => <div>dashboard-title</div>,
  SelectedMonthBadge: () => <div>selected-month</div>,
}));
describe('DashboardPerformanceHeader', () => {
  it('shows the selected month without a redundant date-range picker', () => {
    render(<DashboardPerformanceHeader />);

    expect(screen.getByText('selected-month')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Open date range picker' })).not.toBeInTheDocument();
  });
});
