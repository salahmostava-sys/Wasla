import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useTierRowEditor } from '@modules/employees/hooks/useTierRowEditor';
import type { AppRow, Employee, TierRow } from '@modules/employees/types/tier.types';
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
  package_type: '200 دقيقة / 40 جيجا',
  renewal_date: '2027-03-07',
  delivery_status: 'delivered',
  app_ids: ['app-1'],
  notes: 'شريحة احتياطية',
  created_at: '2026-08-01T00:00:00Z',
};

const defaultApps: AppRow[] = [
  { id: 'app-1', name: 'جاهز', brand_color: '#1f7a4d', text_color: '#ffffff' },
  { id: 'app-2', name: 'هنقرستيشن', brand_color: '#f4c400', text_color: '#1f2937' },
];

const defaultEmployees: Employee[] = [
  { id: 'employee-1', name: 'أحمد علي', sponsorship_status: 'active' },
];

function TierTableHarness({
  rows = [tier],
  apps = defaultApps,
  employees = defaultEmployees,
  allEmployees,
  loading = false,
  search = '',
  onSearchChange,
  hasActiveFilters = false,
  onResetFilters = () => undefined,
  withFileActions = false,
}: Readonly<{
  rows?: TierRow[];
  apps?: AppRow[];
  employees?: Employee[];
  allEmployees?: Employee[];
  loading?: boolean;
  search?: string;
  onSearchChange?: (value: string) => void;
  hasActiveFilters?: boolean;
  onResetFilters?: () => void;
  withFileActions?: boolean;
}> = {}) {
  const editor = useTierRowEditor({
    canEdit: true,
    canDelete: true,
    refetch: async () => undefined,
  });
  return (
    <TierEditableTable
      loading={loading}
      rows={rows}
      employees={employees}
      allEmployees={allEmployees}
      apps={apps}
      sortField={null}
      sortDir={null}
      onSort={() => undefined}
      search={search}
      onSearchChange={onSearchChange}
      hasActiveFilters={hasActiveFilters}
      onResetFilters={onResetFilters}
      canEdit
      canDelete
      editor={editor}
      onDownloadTemplate={withFileActions ? () => undefined : undefined}
      onImportFile={withFileActions ? () => undefined : undefined}
      onExport={withFileActions ? () => undefined : undefined}
      onPrint={withFileActions ? () => undefined : undefined}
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
  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage('ar');
  });

  it('keeps seven table headers and shows skeleton rows instead of an empty state while loading', () => {
    render(<TierTableHarness loading rows={[]} />);

    expect(screen.getByRole('table')).toHaveAttribute('aria-busy', 'true');
    expect(screen.getAllByRole('columnheader')).toHaveLength(7);
    expect(document.querySelectorAll('[data-slot="skeleton-row"]')).toHaveLength(5);
    expect(screen.queryByText(i18n.t('communicationsEmpty'))).not.toBeInTheDocument();
  });

  it('renders the integrated header and seven Communications columns in the required order', () => {
    const onSearchChange = vi.fn();
    render(<TierTableHarness onSearchChange={onSearchChange} withFileActions />);

    expect(screen.getByRole('heading', { level: 1, name: 'شرائح الاتصال' })).toBeInTheDocument();
    const actionsGroup = screen.getByRole('group', { name: 'إجراءات صفحة الاتصالات' });
    const searchbox = within(actionsGroup).getByRole('searchbox', { name: 'البحث في الاتصالات' });
    fireEvent.change(searchbox, { target: { value: '0520' } });
    expect(onSearchChange).toHaveBeenCalledWith('0520');
    expect(within(actionsGroup).getByRole('button', { name: 'إجراءات ملفات الاتصالات' })).toHaveTextContent('ملفات');
    expect(within(actionsGroup).getByRole('button', { name: 'إضافة شريحة' })).toBeInTheDocument();

    expect(screen.getByRole('region', { name: 'جدول الاتصالات' })).toHaveAttribute('tabindex', '0');
    expect(screen.getAllByRole('columnheader').map((header) => header.textContent?.trim())).toEqual([
      'الشريحة',
      'المندوب',
      'الباقة',
      'الحالة',
      'تاريخ التجديد',
      'ملاحظات',
      'إجراءات',
    ]);

    const actionsCell = screen.getByRole('cell', { name: 'إجراءات الاتصال 0500000000' });
    expect(within(actionsCell).getAllByRole('button').map((button) => button.textContent?.trim())).toEqual([
      'تعديل',
      'إلغاء إسناد',
      'حذف',
    ]);
  });

  it('opens edit from the inline Edit button and saves through the existing service layer', async () => {
    mocks.updateTier.mockResolvedValue(undefined);
    render(<TierTableHarness />);

    const actionsCell = screen.getByRole('cell', { name: 'إجراءات الاتصال 0500000000' });
    fireEvent.click(within(actionsCell).getByRole('button', { name: 'تعديل' }));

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

  it('unassigns a SIM directly from the inline Unassign button and disables it when already unassigned', async () => {
    mocks.updateTier.mockImplementation(() => Promise.resolve());
    const unassignedTier: TierRow = {
      ...tier,
      id: 'tier-2',
      sim_number: '0511111111',
      employee_id: '',
      delivery_status: 'not_delivered',
    };
    render(<TierTableHarness rows={[tier, unassignedTier]} />);

    const assignedActions = screen.getByRole('cell', { name: 'إجراءات الاتصال 0500000000' });
    fireEvent.click(within(assignedActions).getByRole('button', { name: 'إلغاء إسناد' }));

    await waitFor(() => expect(mocks.updateTier).toHaveBeenCalledWith('tier-1', {
      employee_id: null,
      delivery_status: 'not_delivered',
    }));

    const unassignedActions = screen.getByRole('cell', { name: 'إجراءات الاتصال 0511111111' });
    expect(within(unassignedActions).getByRole('button', { name: 'إلغاء إسناد' })).toBeDisabled();
  });

  it('requires confirmation containing the SIM number before deletion', async () => {
    mocks.deleteTier.mockResolvedValue(undefined);
    render(<TierTableHarness />);

    const actionsCell = screen.getByRole('cell', { name: 'إجراءات الاتصال 0500000000' });
    fireEvent.click(within(actionsCell).getByRole('button', { name: 'حذف' }));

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
      'SIM',
      'Rider',
      'Package',
      'Status',
      'Renewal Date',
      'Notes',
      'Actions',
    ]);
    const actionsCell = screen.getByRole('cell', { name: 'Actions for communication 0500000000' });
    expect(within(actionsCell).getAllByRole('button').map((button) => button.textContent?.trim())).toEqual([
      'Edit',
      'Unassign',
      'Delete',
    ]);
  });

  it('uses semantic status badges for delivered, not delivered, and absconded riders', () => {
    const abscondedTier: TierRow = {
      ...tier,
      id: 'tier-abs',
      sim_number: '0521480878',
      employee_id: 'employee-abs',
      delivery_status: 'delivered',
    };
    const notDeliveredTier: TierRow = {
      ...tier,
      id: 'tier-2',
      sim_number: '0511111111',
      employee_id: '',
      delivery_status: 'not_delivered',
    };
    render(
      <TierTableHarness
        rows={[tier, abscondedTier, notDeliveredTier]}
        employees={defaultEmployees}
        allEmployees={[
          ...defaultEmployees,
          { id: 'employee-abs', name: 'مندوب هارب', sponsorship_status: 'absconded' },
        ]}
      />,
    );

    expect(screen.getByText('مندوب هارب')).toBeInTheDocument();
    const deliveredBadge = screen.getByText('مسلّمة');
    const abscondedBadge = screen.getByText('هارب — استرجعها');
    const notDeliveredBadge = screen.getByText('غير مسلّمة');

    expect(deliveredBadge.className.split(' ')).toEqual(expect.arrayContaining(['bg-success/10', 'text-success']));
    expect(abscondedBadge.className.split(' ')).toEqual(expect.arrayContaining(['bg-destructive/10', 'text-destructive']));
    expect(notDeliveredBadge.className.split(' ')).toEqual(expect.arrayContaining(['bg-warning/10', 'text-warning']));
  });

  it('keeps notes open for direct editing with placeholder and saves only notes on blur', async () => {
    mocks.updateTier.mockResolvedValue(undefined);
    render(<TierTableHarness />);

    const notes = screen.getByRole('textbox', { name: 'ملاحظات الاتصال 0500000000' });
    expect(notes).toHaveAttribute('placeholder', 'اكتب ملاحظة…');
    expect(notes).toHaveValue('شريحة احتياطية');

    fireEvent.change(notes, { target: { value: ' شريحة احتياطية ' } });
    fireEvent.blur(notes);
    expect(mocks.updateTier).not.toHaveBeenCalled();

    fireEvent.change(notes, { target: { value: 'ملاحظة مباشرة' } });
    fireEvent.blur(notes);

    await waitFor(() => expect(mocks.updateTier).toHaveBeenCalledWith(
      'tier-1',
      { notes: 'ملاحظة مباشرة' },
    ));
  });
});
