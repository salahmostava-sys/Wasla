import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { TierRow } from '@modules/employees/types/tier.types';
import { TierEmptyState, TierPageHeader, TierStats, TierToolbar } from './TierPageSections';

function tier(id: string, overrides: Partial<TierRow> = {}): TierRow {
  return {
    id,
    sim_number: id,
    employee_id: '',
    package_type: '',
    renewal_date: '2026-09-30',
    delivery_status: 'delivered',
    app_ids: [],
    notes: null,
    created_at: '2026-08-01T00:00:00Z',
    ...overrides,
  };
}

describe('tier page sections', () => {
  it('offers filter reset only when filters caused the empty result', () => {
    const onResetFilters = vi.fn();
    const { rerender } = render(
      <TierEmptyState hasActiveFilters onResetFilters={onResetFilters} />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'مسح الفلاتر' }));
    expect(onResetFilters).toHaveBeenCalledOnce();

    rerender(<TierEmptyState hasActiveFilters={false} onResetFilters={onResetFilters} />);
    expect(screen.getByText('لا توجد اتصالات مسجلة')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'مسح الفلاتر' })).not.toBeInTheDocument();
  });

  it('summarizes inventory and renewal states with numeric typography', () => {
    render(
      <TierStats
        referenceDate={new Date('2026-08-08T12:00:00Z')}
        tiers={[
          tier('one', { employee_id: 'employee-1', renewal_date: '2026-08-20' }),
          tier('two', { delivery_status: 'not_delivered', renewal_date: '2026-12-01' }),
        ]}
      />,
    );

    expect(screen.getByText('إجمالي الشرائح').nextElementSibling).toHaveTextContent('2');
    expect(screen.getByText('تجديد قريب (≤30 يوماً)').nextElementSibling).toHaveTextContent('1');
    expect(screen.getAllByText('1').every((value) => value.classList.contains('font-mono'))).toBe(true);
  });

  it('exposes pressed filter state and forwards search changes', () => {
    const onSearchChange = vi.fn();
    const onStatusFilterChange = vi.fn();
    render(
      <TierToolbar
        search=""
        onSearchChange={onSearchChange}
        statusFilter="delivered"
        onStatusFilterChange={onStatusFilterChange}
        loading={false}
        hasActiveFilters
        onResetFilters={vi.fn()}
        visibleCount={2}
        totalCount={3}
      />,
    );

    fireEvent.change(screen.getByRole('searchbox', { name: 'البحث في الاتصالات' }), {
      target: { value: '050' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'غير مسلّمة' }));

    expect(screen.getByRole('button', { name: 'مسلّمة' })).toHaveAttribute('aria-pressed', 'true');
    expect(onSearchChange).toHaveBeenCalledWith('050');
    expect(onStatusFilterChange).toHaveBeenCalledWith('not_delivered');
    expect(screen.getByText('2 من 3 سجل')).toBeInTheDocument();
  });

  it('keeps the search field compact and start-aligned on desktop', () => {
    render(
      <TierToolbar
        search=""
        onSearchChange={vi.fn()}
        statusFilter="all"
        onStatusFilterChange={vi.fn()}
        loading={false}
        hasActiveFilters={false}
        onResetFilters={vi.fn()}
        visibleCount={3}
        totalCount={3}
      />,
    );

    const toolbar = screen.getByRole('region', { name: 'أدوات جدول الاتصالات' });
    const searchbox = screen.getByRole('searchbox', { name: 'البحث في الاتصالات' });
    const searchContainer = Array.from(toolbar.children).find((child) => child.contains(searchbox));

    expect(searchContainer?.className.split(' ')).toEqual(expect.arrayContaining(['sm:w-72', 'sm:flex-none']));
    expect(searchbox.className.split(' ')).toEqual(expect.arrayContaining(['text-start']));
  });

  it('groups Files next to Add SIM in the responsive page actions', () => {
    render(
      <TierPageHeader
        addingRow={false}
        canEdit
        fileActionsLoading={false}
        loading={false}
        onAdd={vi.fn()}
        onDownloadTemplate={vi.fn()}
        onImportFile={vi.fn()}
        onExport={vi.fn()}
        onPrint={vi.fn()}
      />,
    );

    const actions = screen.getByRole('group', { name: 'إجراءات صفحة الاتصالات' });
    expect(within(actions).getAllByRole('button').map((button) => button.textContent?.trim())).toEqual([
      'الملفات',
      'إضافة شريحة',
    ]);
  });
});
