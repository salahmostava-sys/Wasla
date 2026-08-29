import { fireEvent, render, screen, within } from '@testing-library/react';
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

  it('renders file, send, and save actions in the supplied top-row container', () => {
    const actionsContainer = document.createElement('div');
    document.body.append(actionsContainer);

    render(
      <OrdersSpreadsheetToolbar
        {...defaultProps}
        actionsContainer={actionsContainer}
        onOpenTelegramSend={vi.fn()}
      />,
    );

    expect(within(actionsContainer).getByRole('button', { name: 'إجراءات الملفات والبيانات' })).toBeInTheDocument();
    expect(within(actionsContainer).getByRole('button', { name: 'إرسال الطلبات' })).toBeInTheDocument();
    expect(within(actionsContainer).getByRole('button', { name: 'حفظ' })).toBeInTheDocument();
  });

  it('shows which month the grid is editing and lets it be changed', () => {
    const onPrevMonth = vi.fn();
    const onNextMonth = vi.fn();

    render(
      <OrdersSpreadsheetToolbar
        {...defaultProps}
        monthLabelText="يناير 2026"
        onPrevMonth={onPrevMonth}
        onNextMonth={onNextMonth}
      />
    );

    expect(screen.getByText('يناير 2026')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'الشهر السابق' }));
    expect(onPrevMonth).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'الشهر القادم' }));
    expect(onNextMonth).toHaveBeenCalledTimes(1);
  });

  it('omits the month navigator when the page does not supply month handlers', () => {
    render(<OrdersSpreadsheetToolbar {...defaultProps} />);

    expect(screen.queryByRole('button', { name: 'الشهر السابق' })).not.toBeInTheDocument();
  });

  it('marks the active platform filter as pressed', () => {
    render(<OrdersSpreadsheetToolbar {...defaultProps} platformFilter="app-1" />);

    expect(screen.getByRole('button', { name: /جاهز/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /هنقرستيشن/ })).toHaveAttribute('aria-pressed', 'false');
  });

  it('exposes the toolbar as a named region with a labelled search field', () => {
    render(<OrdersSpreadsheetToolbar {...defaultProps} />);

    expect(screen.getByRole('region', { name: 'أدوات جدول الطلبات' })).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'البحث عن مندوب بالاسم' })).toBeInTheDocument();
  });

  it('keeps the compact search and platform filters in one desktop row', () => {
    render(<OrdersSpreadsheetToolbar {...defaultProps} />);

    const toolbar = screen.getByRole('region', { name: 'أدوات جدول الطلبات' });
    expect(toolbar.className.split(' ')).toEqual(expect.arrayContaining(['xl:flex-nowrap']));

    const searchbox = screen.getByRole('searchbox', { name: 'البحث عن مندوب بالاسم' });
    const searchContainer = Array.from(toolbar.children).find((child) => child.contains(searchbox));
    expect(searchContainer?.className.split(' ')).toEqual(expect.arrayContaining(['sm:w-52', 'sm:flex-none']));

    const platformFilters = screen.getByRole('button', { name: /جاهز/ }).parentElement;
    expect(platformFilters?.className.split(' ')).toEqual(
      expect.arrayContaining(['xl:flex-1', 'xl:flex-nowrap', 'xl:overflow-x-auto']),
    );
  });
});
