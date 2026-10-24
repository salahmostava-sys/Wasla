import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useTierRowEditor } from '@modules/employees/hooks/useTierRowEditor';
import type { AppRow, TierRow } from '@modules/employees/types/tier.types';
import { TierEditableTable } from './TierEditableTable';
import i18n from '@app/i18n';
import { Button } from '@shared/components/ui/button';

const mocks = vi.hoisted(() => ({
  updateTier: vi.fn(),
  createTier: vi.fn(),
  deleteTier: vi.fn(),
  deleteTiers: vi.fn(),
  toast: vi.fn(),
}));

vi.mock('@services/employeeTierService', () => ({
  employeeTierService: {
    updateTier: mocks.updateTier,
    createTier: mocks.createTier,
    deleteTier: mocks.deleteTier,
    deleteTiers: mocks.deleteTiers,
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

const defaultApps: AppRow[] = [
  { id: 'app-1', name: 'جاهز', brand_color: '#1f7a4d', text_color: '#ffffff' },
  { id: 'app-2', name: 'هنقرستيشن', brand_color: '#f4c400', text_color: '#1f2937' },
];

function TierTableHarness({
  rows = [tier],
  apps = defaultApps,
  loading = false,
}: Readonly<{ rows?: TierRow[]; apps?: AppRow[]; loading?: boolean }> = {}) {
  const editor = useTierRowEditor({
    canEdit: true,
    canDelete: true,
    refetch: async () => undefined,
  });
  return (
    <TierEditableTable
      loading={loading}
      rows={rows}
      employees={[{ id: 'employee-1', name: 'أحمد علي', sponsorship_status: 'active' }]}
      apps={apps}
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

function BulkDeleteHarness() {
  const editor = useTierRowEditor({
    canEdit: true,
    canDelete: true,
    refetch: async () => undefined,
  });
  return (
    <>
      <Button type="button" onClick={() => editor.setSelectedIds(new Set(['tier-1']))}>select-test</Button>
      <Button type="button" onClick={() => editor.requestBulkDelete()}>bulk-delete-test</Button>
      <TierEditableTable
        loading={false}
        rows={[tier]}
        employees={[]}
        apps={defaultApps}
        sortField={null}
        sortDir={null}
        onSort={() => undefined}
        hasActiveFilters={false}
        onResetFilters={() => undefined}
        canEdit
        canDelete
        editor={editor}
      />
    </>
  );
}

describe('TierEditableTable', () => {
  it('keeps eight table headers and shows skeleton rows instead of an empty state while loading', () => {
    render(<TierTableHarness loading rows={[]} />);

    expect(screen.getByRole('table')).toHaveAttribute('aria-busy', 'true');
    expect(screen.getAllByRole('columnheader')).toHaveLength(8);
    expect(document.querySelectorAll('[data-slot="skeleton-row"]')).toHaveLength(5);
    expect(screen.queryByText(i18n.t('communicationsEmpty'))).not.toBeInTheDocument();
  });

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
      'إجراءات الاتصال 0500000000',
    ]);
  });

  it('opens edit from the vertical actions menu and saves through the existing service layer', async () => {
    mocks.updateTier.mockResolvedValue(undefined);
    render(<TierTableHarness />);

    fireEvent.click(screen.getByRole('button', { name: 'إجراءات الاتصال 0500000000' }));
    const editAction = screen.getByRole('menuitem', { name: 'تعديل' });
    expect(editAction).toHaveTextContent(/^تعديل$/);
    expect(editAction).not.toHaveTextContent('0500000000');
    fireEvent.click(editAction);
    const dialog = screen.getByRole('dialog', { name: 'تعديل الاتصال' });
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'الملاحظات' }), {
      target: { value: 'ملاحظة محدثة' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'حفظ التعديلات' }));

    await waitFor(() => expect(mocks.updateTier).toHaveBeenCalledWith(
      'tier-1',
      expect.objectContaining({ notes: 'ملاحظة محدثة' }),
    ));
  });

  it('requires confirmation containing the SIM number before deletion', async () => {
    mocks.deleteTier.mockResolvedValue(undefined);
    render(<TierTableHarness />);

    fireEvent.click(screen.getByRole('button', { name: 'إجراءات الاتصال 0500000000' }));
    const deleteAction = screen.getByRole('menuitem', { name: 'حذف' });
    expect(deleteAction).toHaveTextContent(/^حذف$/);
    expect(deleteAction).not.toHaveTextContent('0500000000');
    fireEvent.click(deleteAction);
    const dialog = screen.getByRole('dialog', { name: 'حذف الاتصال؟' });
    expect(within(dialog).getByText(/0500000000/)).toBeInTheDocument();
    expect(mocks.deleteTier).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole('button', { name: 'تأكيد الحذف' }));
    await waitFor(() => expect(mocks.deleteTier).toHaveBeenCalledWith('tier-1'));
  });

  it('bulk delete asks in the app dialog: cancel deletes nothing, confirm deletes once', async () => {
    const confirmSpy = vi.spyOn(globalThis, 'confirm');
    mocks.deleteTiers.mockResolvedValue(undefined);
    render(<BulkDeleteHarness />);

    fireEvent.click(screen.getByRole('button', { name: 'select-test' }));
    fireEvent.click(screen.getByRole('button', { name: 'bulk-delete-test' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent(i18n.t('confirmTiersBulkDeleteDescription', { count: 1 }));

    fireEvent.click(within(dialog).getByRole('button', { name: i18n.t('cancel') }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(mocks.deleteTiers).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'bulk-delete-test' }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: i18n.t('confirmDeleteAction') }));
    await waitFor(() => expect(mocks.deleteTiers).toHaveBeenCalledTimes(1));
    expect(mocks.deleteTiers).toHaveBeenCalledWith(['tier-1']);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(confirmSpy).not.toHaveBeenCalled();
    confirmSpy.mockRestore();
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
    fireEvent.click(screen.getByRole('button', { name: 'Actions for communication 0500000000' }));
    expect(screen.getByRole('menuitem', { name: 'Edit' })).toHaveTextContent(/^Edit$/);
    expect(screen.getByRole('menuitem', { name: 'Delete' })).toHaveTextContent(/^Delete$/);
  });

  it('uses semantic delivered colors and each platform brand color', () => {
    const notDeliveredTier = {
      ...tier,
      id: 'tier-2',
      sim_number: '0511111111',
      delivery_status: 'not_delivered',
      app_ids: ['app-2'],
    };
    render(<TierTableHarness rows={[tier, notDeliveredTier]} />);

    // Badge is a single flat element (no separate content wrapper), so the
    // text node's own element already carries the semantic classes.
    const deliveredBadge = screen.getByText('مسلّمة');
    const notDeliveredBadge = screen.getByText('غير مسلّمة');
    expect(deliveredBadge?.className.split(' ')).toEqual(
      expect.arrayContaining(['bg-success/10', 'text-success']),
    );
    expect(notDeliveredBadge?.className.split(' ')).toEqual(
      expect.arrayContaining(['bg-warning/10', 'text-warning']),
    );
    expect(screen.getByText('جاهز')).toHaveStyle({ backgroundColor: '#1f7a4d', color: '#ffffff' });
    expect(screen.getByText('هنقرستيشن')).toHaveStyle({ backgroundColor: '#f4c400', color: '#1f2937' });
  });

  it('keeps notes open for direct editing and saves them on blur', async () => {
    mocks.updateTier.mockResolvedValue(undefined);
    render(<TierTableHarness />);

    const notes = screen.getByRole('textbox', { name: 'ملاحظات الاتصال 0500000000' });
    expect(notes).toHaveValue('شريحة احتياطية');
    fireEvent.change(notes, { target: { value: 'ملاحظة مباشرة' } });
    fireEvent.blur(notes);

    await waitFor(() => expect(mocks.updateTier).toHaveBeenCalledWith(
      'tier-1',
      expect.objectContaining({ notes: 'ملاحظة مباشرة' }),
    ));
  });
});
