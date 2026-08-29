import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { OrdersGridTable } from './OrdersGridTable';

vi.mock('@shared/hooks/useAppColors', () => ({
  getAppColor: () => ({
    bg: '#11111122',
    text: '#111111',
    cellBg: '#ffffff',
    val: '#111111',
  }),
}));

const baseProps = {
  tableRef: { current: null },
  seqColMin: 36,
  repColMin: 132,
  days: 2,
  year: 2026,
  month: 3,
  today: -1,
  visibleApps: [{ id: 'app-1', name: 'Talabat' }],
  appColorsList: [],
  expandedEmp: new Set<string>(),
  cellPopover: null,
  canEditMonth: true,
  dayArr: [1, 2],
  getVal: vi.fn(() => 0),
  getActiveApps: vi.fn(() => [{ id: 'app-1', name: 'Talabat' }]),
  empDayTotal: vi.fn(() => 0),
  empMonthTotal: vi.fn(() => 0),
  empAppMonthTotal: vi.fn(() => 0),
  shortName: (name: string) => name,
  toggleExpand: vi.fn(),
  handleCellClick: vi.fn(),
};

describe('OrdersGridTable', () => {
  it('renders loading state', () => {
    render(<OrdersGridTable {...baseProps} loading filteredEmployees={[]} />);
    expect(screen.getByText(/جاري التحميل/i)).toBeInTheDocument();
  });

  it('renders empty state with no employees', () => {
    render(<OrdersGridTable {...baseProps} loading={false} filteredEmployees={[]} />);
    expect(screen.getByText('لا يوجد مناديب')).toBeInTheDocument();
  });

  it('handles expand and cell click actions', () => {
    const toggleExpand = vi.fn();
    const handleCellClick = vi.fn();

    render(
      <OrdersGridTable
        {...baseProps}
        loading={false}
        toggleExpand={toggleExpand}
        handleCellClick={handleCellClick}
        filteredEmployees={[{ id: 'emp-1', name: 'Ahmed Ali' }]}
      />
    );

    const expandButton = screen.getByRole('button', { name: 'عرض منصات Ahmed Ali' });
    expect(expandButton).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(expandButton);
    expect(toggleExpand).toHaveBeenCalledWith('emp-1');

    const dayButton = screen.getByRole('button', { name: 'طلبات Ahmed Ali يوم 1: 0' });
    fireEvent.click(dayButton);
    expect(handleCellClick).toHaveBeenCalled();
  });

  it('tells an empty search apart from a month with no riders', () => {
    const { unmount } = render(
      <OrdersGridTable {...baseProps} loading={false} filteredEmployees={[]} searchActive />
    );
    expect(screen.getByText('لا يوجد مندوب يطابق البحث')).toBeInTheDocument();
    expect(screen.queryByText('لا يوجد مناديب')).not.toBeInTheDocument();
    unmount();

    render(<OrdersGridTable {...baseProps} loading={false} filteredEmployees={[]} />);
    expect(screen.getByText('لا يوجد مناديب')).toBeInTheDocument();
    expect(screen.queryByText('لا يوجد مندوب يطابق البحث')).not.toBeInTheDocument();
  });

  it('does not show an empty state while the month is still loading', () => {
    render(<OrdersGridTable {...baseProps} loading filteredEmployees={[]} />);

    expect(screen.queryByText('لا يوجد مناديب')).not.toBeInTheDocument();
    expect(screen.queryByText('لا يوجد مندوب يطابق البحث')).not.toBeInTheDocument();
  });

  it('scopes column headers and keeps rider identity as a row header', () => {
    render(
      <OrdersGridTable
        {...baseProps}
        loading={false}
        filteredEmployees={[{ id: 'emp-1', name: 'Ahmed Ali' }]}
      />
    );

    // The rider column is the row's identity, so it reads as a rowheader rather
    // than an anonymous cell when scanning the dense grid with a screen reader.
    const riderHeader = screen.getByRole('rowheader', { name: /Ahmed Ali/ });
    expect(riderHeader).toHaveAttribute('scope', 'row');

    for (const name of ['م', 'المندوب / المنصة', 'المجموع', '1', '2']) {
      expect(screen.getByRole('columnheader', { name })).toHaveAttribute('scope', 'col');
    }
  });

  it('pins the identity and total columns with direction-agnostic offsets', () => {
    render(
      <OrdersGridTable
        {...baseProps}
        loading={false}
        filteredEmployees={[{ id: 'emp-1', name: 'Ahmed Ali' }]}
      />
    );

    // Physical `right`/`left` pinned these columns to the wrong edge in LTR.
    const seqHeader = screen.getByRole('columnheader', { name: 'م' });
    expect(seqHeader.className).toContain('start-0');

    const riderHeader = screen.getByRole('columnheader', { name: 'المندوب / المنصة' });
    expect(riderHeader.style.insetInlineStart).toBe(`${baseProps.seqColMin}px`);
    expect(riderHeader.style.right).toBe('');

    const totalHeader = screen.getByRole('columnheader', { name: 'المجموع' });
    expect(totalHeader.className).toContain('end-0');
  });

  it('uses compact day columns so more of the month fits on screen', () => {
    render(
      <OrdersGridTable
        {...baseProps}
        loading={false}
        filteredEmployees={[{ id: 'emp-1', name: 'Ahmed Ali' }]}
      />
    );

    const table = screen.getByRole('table', { name: 'شبكة الطلبات اليومية' });
    expect(table).toHaveStyle({ minWidth: '288px' });
    expect(screen.getByRole('columnheader', { name: '1' })).toHaveStyle({ minWidth: '32px' });
    const riderButton = screen.getByRole('button', { name: 'عرض منصات Ahmed Ali' });
    expect(riderButton.className.split(' ')).toEqual(expect.arrayContaining(['h-9', 'min-h-9']));
  });
});
