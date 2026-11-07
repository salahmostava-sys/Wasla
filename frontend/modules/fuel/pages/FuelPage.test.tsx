import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import { useFuelPage } from '@modules/fuel/hooks/useFuelPage';
import FuelPage from './FuelPage';
import { MemoryRouter } from 'react-router-dom';

vi.mock('@app/providers/LanguageContext', () => ({ useLanguage: () => ({ isRTL: true }) }));
vi.mock('@shared/hooks/useAuthQueryGate', () => ({ useAuthQueryGate: () => ({ authLoading: false }) }));
vi.mock('@modules/fuel/hooks/useFuelPage', () => ({ useFuelPage: vi.fn() }));
vi.mock('@modules/fuel/components/FuelSummaryTable', () => ({ FuelSummaryTable: () => <div data-testid="fuel-summary-table" /> }));
vi.mock('@modules/fuel/components/FuelImportDialog', () => ({ FuelImportDialog: () => null }));

const refetch = vi.fn(() => Promise.resolve());

function mockFuelPage(mileageError: Error | null) {
  vi.mocked(useFuelPage).mockReturnValue({
    selectedMonth: '07', selectedYear: '2026', search: '', filterSearch: '', setSearch: vi.fn(),
    platformTab: 'all', setPlatformTab: vi.fn(), employees: [], apps: [], monthYear: '2026-07',
    ridersForTab: [], assignmentHistory: [], loading: false, filteredMonthly: [], filteredDaily: [],
    dailyRows: [], monthDailyRows: [], dailyOrderRows: [], monthOrdersMap: {}, saveMetricCell: vi.fn(),
    totalKm: 0, totalFuel: 0, totalOrders: 0, avgCostPerKm: 0,
    permissions: { can_view: true, can_edit: true, can_delete: true },
    bulkUpsertDailyMileage: vi.fn(), error: mileageError, mileageError, mileageFetching: false, refetch,
  } as unknown as ReturnType<typeof useFuelPage>);
}

describe('P12 fuel mileage failure', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('ar');
    vi.clearAllMocks();
  });

  it('shows a retryable error instead of zero totals and disables file actions', () => {
    mockFuelPage(new Error('network down'));
    render(<MemoryRouter><FuelPage /></MemoryRouter>);

    expect(screen.getByText(i18n.t('fuelFetchDataError'))).toBeInTheDocument();
    expect(screen.getByText('network down')).toBeInTheDocument();
    expect(screen.queryByText(i18n.t('fuelTotalKm'))).not.toBeInTheDocument();
    expect(screen.queryByTestId('fuel-summary-table')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: i18n.t('fileActionsLabel') })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: i18n.t('retry') }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it('shows totals, table and enabled file actions when mileage loads', () => {
    mockFuelPage(null);
    render(<MemoryRouter><FuelPage /></MemoryRouter>);

    expect(screen.getByText(i18n.t('fuelTotalKm'))).toBeInTheDocument();
    expect(screen.getByTestId('fuel-summary-table')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: i18n.t('fileActionsLabel') })).toBeEnabled();
  });
});
