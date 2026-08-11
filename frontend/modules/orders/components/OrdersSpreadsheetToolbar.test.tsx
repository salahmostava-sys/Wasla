import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { OrdersSpreadsheetToolbar } from './OrdersSpreadsheetToolbar';

describe('OrdersSpreadsheetToolbar', () => {
  const defaultProps = {
    appColorsList: [],
    apps: [
      { id: 'app-1', name: 'جاهز', code: 'jahez', work_type: 'orders' as const },
      { id: 'app-2', name: 'هنقرستيشن', code: 'hungerstation', work_type: 'orders' as const },
    ],
    search: '',
    onSearchChange: vi.fn(),
    monthGrandTotal: 1200,
    allPlatformsGrandTotal: 1500,
    monthDailyAvg: 40,
    filteredEmployeesCount: 15,
    platformFilter: 'all',
    onPlatformFilter: vi.fn(),
    platformOrderTotals: { 'app-1': 700, 'app-2': 500 },
    onExport: vi.fn(),
    onTemplate: vi.fn(),
    onImportFile: vi.fn(),
    onPrint: vi.fn(),
    onSave: vi.fn(),
    onLockMonth: vi.fn(),
    onBulkDelete: vi.fn(),
    canEdit: true,
    canShowSave: true,
    canShowLock: true,
    saving: false,
    lockingMonth: false,
    isMonthLocked: false,
  };

  it('renders search input and platform filter badges', () => {
    render(<OrdersSpreadsheetToolbar {...defaultProps} />);

    expect(screen.getByPlaceholderText('بحث بالاسم...')).toBeInTheDocument();
    expect(screen.getByText('جاهز')).toBeInTheDocument();
    expect(screen.getByText('هنقرستيشن')).toBeInTheDocument();
  });

  it('calls onSearchChange when search query is typed', () => {
    const onSearchChange = vi.fn();
    render(<OrdersSpreadsheetToolbar {...defaultProps} onSearchChange={onSearchChange} />);

    const searchInput = screen.getByPlaceholderText('بحث بالاسم...');
    fireEvent.change(searchInput, { target: { value: 'علي' } });

    expect(onSearchChange).toHaveBeenCalledWith('علي');
  });

  it('calls onPlatformFilter when a platform chip is clicked', () => {
    const onPlatformFilter = vi.fn();
    render(<OrdersSpreadsheetToolbar {...defaultProps} onPlatformFilter={onPlatformFilter} />);

    fireEvent.click(screen.getByText('جاهز'));
    expect(onPlatformFilter).toHaveBeenCalledWith('app-1');
  });

  it('renders save button when enabled', () => {
    render(<OrdersSpreadsheetToolbar {...defaultProps} />);

    expect(screen.getByRole('button', { name: 'حفظ' })).toBeInTheDocument();
  });
});
