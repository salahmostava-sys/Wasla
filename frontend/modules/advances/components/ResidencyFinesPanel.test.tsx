import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import { toast } from '@shared/components/ui/sonner';
import { ResidencyFinesPanel } from './ResidencyFinesPanel';

const mocks = vi.hoisted(() => ({
  list: vi.fn(), create: vi.fn(), remove: vi.fn(), importMany: vi.fn(),
  download: vi.fn(), read: vi.fn(), print: vi.fn(),
}));
vi.mock('@services/residencyFineService', () => ({
  residencyFineService: { list: mocks.list, create: mocks.create, remove: mocks.remove, importMany: mocks.importMany },
}));
vi.mock('@shared/lib/xlsx', () => ({ downloadAoaWorkbook: mocks.download, readExcelMatrix: mocks.read }));
vi.mock('@shared/lib/printTable', () => ({ printHtmlTable: mocks.print }));

const headers = ['اسم الموظف', 'رقم الهوية', 'تاريخ التجديد', 'المبلغ', 'شهر الخصم', 'ملاحظات'];

function renderPanel(canEdit = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ResidencyFinesPanel uid="user-1" enabled employees={[{ id: 'e1', name: 'Ahmed Ali', national_id: '2400000000' }]} canEdit={canEdit} canDelete />
    </QueryClientProvider>,
  );
}

describe('ResidencyFinesPanel', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
    mocks.list.mockReset();
    mocks.create.mockReset();
    mocks.download.mockReset();
    mocks.importMany.mockReset();
    mocks.print.mockReset();
  });

  it('lists recorded fines with their deduction month and total', async () => {
    mocks.list.mockResolvedValue([{
      id: 'f1', employee_id: 'e1', amount: 500, incident_date: '2026-10-12', apply_month: '2026-11',
      payment_status: 'unpaid', note: 'Late renewal', employees: { name: 'Ahmed Ali', national_id: '2400000000' },
    }]);
    renderPanel();

    expect(await screen.findByRole('cell', { name: 'Ahmed Ali' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '2026-11' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete fine for Ahmed Ali' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: i18n.t('fileActionsLabel') }));
    fireEvent.click(await screen.findByRole('menuitem', { name: i18n.t('exportExcel') }));
    expect(mocks.download).toHaveBeenCalledWith(
      [headers, ['Ahmed Ali', '2400000000', '2026-10-12', 500, '2026-11', 'Late renewal']],
      expect.objectContaining({ fileName: expect.stringMatching(/^residency_fines_/) }),
    );

    fireEvent.click(screen.getByRole('button', { name: i18n.t('fileActionsLabel') }));
    fireEvent.click(await screen.findByRole('menuitem', { name: i18n.t('printTable') }));
    const printTable = mocks.print.mock.calls[0][0] as HTMLTableElement;
    expect(printTable).toHaveTextContent('Ahmed Ali');
    expect(printTable.querySelector('button')).toBeNull();
  });

  it('refuses to save a fine without a rider and an amount', async () => {
    mocks.list.mockResolvedValue([]);
    renderPanel();

    fireEvent.click(await screen.findByRole('button', { name: 'Add residency fine' }));
    fireEvent.click(screen.getByRole('button', { name: i18n.t('save') }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Choose a rider and enter an amount above zero.');
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it('hides adding for users who cannot edit', async () => {
    mocks.list.mockResolvedValue([]);
    renderPanel(false);

    expect(await screen.findByText('No residency fines recorded')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add residency fine' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: i18n.t('fileActionsLabel') }));
    await screen.findByRole('menuitem', { name: i18n.t('downloadTemplate') });
    expect(screen.queryByRole('menuitem', { name: i18n.t('importExcel') })).not.toBeInTheDocument();
  });

  it('downloads a blank import template and reports imported rows after submitting the spreadsheet', async () => {
    const successToast = vi.spyOn(toast, 'success').mockImplementation(() => '');
    mocks.list.mockResolvedValue([]);
    mocks.read.mockResolvedValue([headers, ['Ahmed Ali', '2400000000', '2026-12-10', 125, '2027-01', '']]);
    mocks.importMany.mockResolvedValue(1);
    const { container } = renderPanel();
    fireEvent.click(await screen.findByRole('button', { name: i18n.t('fileActionsLabel') }));
    fireEvent.click(await screen.findByRole('menuitem', { name: i18n.t('downloadTemplate') }));
    expect(mocks.download).toHaveBeenCalledWith([headers], expect.objectContaining({ fileName: 'template_residency_fines.xlsx' }));

    fireEvent.change(container.querySelector('input[type=file]')!, { target: { files: [new File([], 'fines.xlsx')] } });
    await waitFor(() => expect(successToast).toHaveBeenCalledWith(i18n.t('residencyFineImportResult', { imported: 1, skipped: 0 })));
    expect(mocks.importMany).toHaveBeenCalledExactlyOnceWith([
      { employeeId: 'e1', renewalDate: '2026-12-10', applyMonth: '2027-01', amount: 125, note: '' },
    ]);
    successToast.mockRestore();
  });
});
