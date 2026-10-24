import { render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { DashboardPerformanceHeader } from './DashboardPerformanceHeader';

vi.mock('@modules/dashboard/components/DashboardHeaderShared', () => ({
  DashboardBreadcrumbTitle: () => <div>dashboard-title</div>,
}));
describe('DashboardPerformanceHeader', () => {
  it('leaves the month to the global picker instead of repeating it', () => {
    render(<DashboardPerformanceHeader />);

    expect(screen.getByText('dashboard-title')).toBeInTheDocument();
    expect(screen.queryByText('selected-month')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Open date range picker' })).not.toBeInTheDocument();
  });
});
