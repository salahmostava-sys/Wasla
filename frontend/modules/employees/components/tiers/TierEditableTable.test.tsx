import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useTierRowEditor } from '@modules/employees/hooks/useTierRowEditor';
import type { TierRow } from '@modules/employees/types/tier.types';
import { TierEditableTable } from './TierEditableTable';

const tier: TierRow = {
  id: 'tier-1',
  sim_number: '0500000000',
  employee_id: 'employee-1',
  package_type: '20GB',
  renewal_date: '2026-09-01',
  delivery_status: 'delivered',
  app_ids: [],
  notes: null,
  created_at: '2026-08-01T00:00:00Z',
};

function TierTableHarness() {
  const editor = useTierRowEditor({
    canEdit: true,
    canDelete: true,
    refetch: async () => undefined,
  });
  return (
    <TierEditableTable
      loading={false}
      rows={[tier]}
      employees={[{ id: 'employee-1', name: 'أحمد علي', sponsorship_status: 'active' }]}
      apps={[]}
      sortField={null}
      sortDir={null}
      onSort={() => undefined}
      hasActiveFilters={false}
      onResetFilters={() => undefined}
      canEdit
      editor={editor}
    />
  );
}

describe('TierEditableTable', () => {
  it('keeps the extracted table keyboard-labelled and selects its visible rows', () => {
    render(<TierTableHarness />);

    expect(screen.getByRole('region', { name: 'جدول شرائح الموظفين' })).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('columnheader', { name: 'رقم الشريحة' })).toBeInTheDocument();
    expect(screen.getAllByRole('columnheader').every((header) => header.getAttribute('scope') === 'col')).toBe(true);

    const selectAll = screen.getByRole('checkbox', { name: 'تحديد كل الصفوف' });
    const rowSelection = screen.getByRole('checkbox', { name: 'تحديد الشريحة 0500000000' });
    fireEvent.click(selectAll);

    expect(rowSelection).toBeChecked();
  });
});
