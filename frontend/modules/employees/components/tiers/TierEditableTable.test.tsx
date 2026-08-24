import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useTierRowEditor } from '@modules/employees/hooks/useTierRowEditor';
import type { TierRow } from '@modules/employees/types/tier.types';
import { TierEditableTable } from './TierEditableTable';
import i18n from '@app/i18n';

const mocks = vi.hoisted(() => ({
  updateTier: vi.fn(),
  createTier: vi.fn(),
  deleteTier: vi.fn(),
  toast: vi.fn(),
}));

vi.mock('@services/employeeTierService', () => ({
  employeeTierService: {
    updateTier: mocks.updateTier,
    createTier: mocks.createTier,
    deleteTier: mocks.deleteTier,
  },
}));

vi.mock('@shared/hooks/use-toast', () => ({
  useToast: () => ({ toast: mocks.toast }),
}));

const tier: TierRow = {
  id: 'tier-1',
  sim_number: '0500000000',
  employee_id: 'employee-1',
  package_type: '20GB',
  renewal_date: '2026-09-01',
  delivery_status: 'delivered',
  app_ids: ['app-1'],
  notes: 'شريحة احتياطية',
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
      apps={[{ id: 'app-1', name: 'جاهز', brand_color: '#000', text_color: '#fff' }]}
      sortField={null}
      sortDir={null}
      onSort={() => undefined}
      hasActiveFilters={false}
      onResetFilters={() => undefined}
      canEdit
      canDelete
      editor={editor}
    />
  );
}

describe('TierEditableTable', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage('ar');
  });

  it('renders the eight Communications columns in the required order', () => {
    render(<TierTableHarness />);

    expect(screen.getByRole('region', { name: 'جدول الاتصالات' })).toHaveAttribute('tabindex', '0');
    expect(screen.getAllByRole('columnheader').map((header) => header.textContent?.trim())).toEqual([
      'م',
      'رقم الشريحة',
      'المندوب',
      'نوع الباقة',
      'الحالة',
      'المنصات',
      'الملاحظات',
      'الإجراءات',
    ]);

    const actionsCell = screen.getByRole('cell', { name: 'إجراءات الاتصال 0500000000' });
    expect(within(actionsCell).getAllByRole('button').map((button) => button.getAttribute('aria-label'))).toEqual([
      'تعديل الاتصال 0500000000',
      'حذف الاتصال 0500000000',
    ]);
  });

  it('edits notes through the existing service layer', async () => {
    mocks.updateTier.mockResolvedValue(undefined);
    render(<TierTableHarness />);

    fireEvent.click(screen.getByRole('button', { name: 'تعديل الاتصال 0500000000' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'الملاحظات' }), {
      target: { value: 'ملاحظة محدثة' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ التعديلات' }));

    await waitFor(() => expect(mocks.updateTier).toHaveBeenCalledWith(
      'tier-1',
      expect.objectContaining({ notes: 'ملاحظة محدثة' }),
    ));
  });

  it('requires confirmation containing the SIM number before deletion', async () => {
    mocks.deleteTier.mockResolvedValue(undefined);
    render(<TierTableHarness />);

    fireEvent.click(screen.getByRole('button', { name: 'حذف الاتصال 0500000000' }));
    const dialog = screen.getByRole('dialog', { name: 'حذف الاتصال؟' });
    expect(within(dialog).getByText(/0500000000/)).toBeInTheDocument();
    expect(mocks.deleteTier).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole('button', { name: 'تأكيد الحذف' }));
    await waitFor(() => expect(mocks.deleteTier).toHaveBeenCalledWith('tier-1'));
  });

  it('renders the required table terminology in English LTR', async () => {
    await i18n.changeLanguage('en');
    render(<TierTableHarness />);

    expect(screen.getAllByRole('columnheader').map((header) => header.textContent?.trim())).toEqual([
      '#',
      'SIM Number',
      'Rider',
      'Package Type',
      'Status',
      'Platforms',
      'Notes',
      'Actions',
    ]);
    expect(screen.getByRole('button', { name: 'Edit communication 0500000000' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete communication 0500000000' })).toBeInTheDocument();
  });
});
