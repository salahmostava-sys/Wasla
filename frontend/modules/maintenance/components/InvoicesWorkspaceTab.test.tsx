import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

/**
 * The invoice archive, end to end from the button to the cache.
 *
 * Only the network edges are stubbed — the real useMaintenanceInvoices and
 * useDeleteMaintenanceInvoice run against a real QueryClient, so the cache assertions
 * below describe what the archive actually does rather than what a mocked hook was told
 * to report. That matters here specifically: the bug being fixed was an invoice that
 * survived in server state, so a test that stubbed the cache away would prove nothing.
 */

const { toastMock, permissionsMock } = vi.hoisted(() => ({
  toastMock: vi.fn(),
  permissionsMock: { can_view: true, can_edit: true, can_delete: true },
}));

vi.mock('@services/supabase/client', () => ({
  supabase: { from: vi.fn(), rpc: vi.fn(), auth: { getUser: vi.fn() }, storage: { from: vi.fn() } },
}));

vi.mock('@services/maintenanceService', async (importOriginal) => {
  // The real isInvoiceConsumedByMaintenance is kept: classifying the blocked-delete
  // error is part of what these tests are checking.
  const actual = await importOriginal<typeof import('@services/maintenanceService')>();
  return {
    ...actual,
    getMaintenanceInvoices: vi.fn(),
    deleteMaintenanceInvoice: vi.fn(),
  };
});

vi.mock('@services/storageService', () => ({
  storageService: { createSignedUrl: vi.fn(), removeFile: vi.fn() },
}));

vi.mock('@shared/hooks/use-toast', () => ({ useToast: () => ({ toast: toastMock }) }));

vi.mock('@shared/hooks/usePermissions', () => ({
  usePermissions: () => ({ permissions: permissionsMock, loading: false }),
}));

vi.mock('@shared/hooks/useAuthQueryGate', () => ({
  useAuthQueryGate: () => ({ enabled: true, authReady: true, userId: 'user-1', authLoading: false }),
  authQueryUserId: (id: string | null | undefined) => id ?? '__none__',
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'ar', dir: () => 'rtl' } }),
}));

const maintenanceService = await import('@services/maintenanceService');
const { storageService } = await import('@services/storageService');
const { InvoicesWorkspaceTab } = await import('./InvoicesWorkspaceTab');

const INVOICE_KEY = ['maintenance_invoices', 'user-1'];

const invoiceA = {
  id: 'inv-a',
  invoice_number: 'A-100',
  invoice_date: '2026-08-01',
  supplier: 'Supplier A',
  attachment_url: 'a.jpg',
  maintenance_invoice_items: [{ id: 'ia1', item_name: 'part A1', quantity: 2, unit_cost: 50 }],
};
const invoiceB = {
  id: 'inv-b',
  invoice_number: 'B-200',
  invoice_date: '2026-08-02',
  supplier: 'Supplier B',
  attachment_url: 'b.jpg',
  maintenance_invoice_items: [{ id: 'ib1', item_name: 'part B1', quantity: 1, unit_cost: 90 }],
};

/**
 * Stands in for the rows the database holds. The archive invalidates and refetches after
 * a delete, so server state — not the optimistic cache edit — decides what is finally
 * shown. Modelling it as real state is the only way these tests can tell "deleted" from
 * "briefly hidden", which is the exact distinction the ghost-record bug turned on.
 */
let serverInvoices: Array<typeof invoiceA>;

let queryClient: QueryClient;

const wrapper = ({ children }: Readonly<{ children: ReactNode }>) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);

const renderArchive = async () => {
  const view = render(<InvoicesWorkspaceTab />, { wrapper });
  await screen.findByText('#A-100');
  return view;
};

const deleteInvoiceA = async () => {
  fireEvent.click(screen.getByRole('button', { name: /deleteInvoice #A-100/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'deleteInvoice' }));
};

const cachedIds = () =>
  (queryClient.getQueryData(INVOICE_KEY) as Array<{ id: string }> | undefined)?.map((row) => row.id);

beforeEach(() => {
  vi.clearAllMocks();
  permissionsMock.can_delete = true;
  serverInvoices = [invoiceA, invoiceB];
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  vi.mocked(maintenanceService.getMaintenanceInvoices).mockImplementation(
    async () => [...serverInvoices] as never,
  );
  vi.mocked(maintenanceService.deleteMaintenanceInvoice).mockImplementation(async (invoiceId) => {
    const row = serverInvoices.find((invoice) => invoice.id === invoiceId);
    serverInvoices = serverInvoices.filter((invoice) => invoice.id !== invoiceId);
    return row?.attachment_url ?? null;
  });
  vi.mocked(storageService.removeFile).mockResolvedValue(undefined);
});

describe('InvoicesWorkspaceTab — deleting an invoice', () => {
  it('A. removes the invoice from the archive and cleans its attachment', async () => {
    await renderArchive();
    await deleteInvoiceA();

    await waitFor(() => expect(screen.queryByText('#A-100')).not.toBeInTheDocument());
    expect(maintenanceService.deleteMaintenanceInvoice).toHaveBeenCalledWith('inv-a');
    expect(storageService.removeFile).toHaveBeenCalledWith('invoice-attachments', 'a.jpg');
    expect(toastMock).toHaveBeenCalledWith(expect.objectContaining({ title: 'deleteInvoiceSuccess' }));
  });

  it('G. leaves unrelated invoices untouched', async () => {
    await renderArchive();
    await deleteInvoiceA();

    await waitFor(() => expect(screen.queryByText('#A-100')).not.toBeInTheDocument());
    expect(screen.getByText('#B-200')).toBeInTheDocument();
    expect(cachedIds()).toEqual(['inv-b']);
  });

  it('H. drops the deleted invoice from price comparison and best-price data', async () => {
    await renderArchive();
    // Its item is quoted before the delete...
    fireEvent.click(screen.getByRole('tab', { name: /باحث أفضل سعر/ }));
    fireEvent.change(screen.getByLabelText('اسم الصنف المطلوب'), { target: { value: 'part A1' } });
    expect(await screen.findByText('part A1')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /أرشيف الفواتير/ }));
    await deleteInvoiceA();
    await waitFor(() => expect(screen.queryByText('#A-100')).not.toBeInTheDocument());

    // ...and gone from the quote search afterwards, because its items went with it.
    fireEvent.click(screen.getByRole('tab', { name: /باحث أفضل سعر/ }));
    await waitFor(() => expect(screen.queryByText('part A1')).not.toBeInTheDocument());
  });

  it('E/I. does not come back when the server is re-read', async () => {
    await renderArchive();
    await deleteInvoiceA();
    await waitFor(() => expect(screen.queryByText('#A-100')).not.toBeInTheDocument());

    // The success path invalidates, which refetches; force another read for good measure
    // — this is the "refresh the page / navigate back" case.
    await queryClient.refetchQueries({ queryKey: INVOICE_KEY });

    await waitFor(() => expect(cachedIds()).toEqual(['inv-b']));
    expect(screen.queryByText('#A-100')).not.toBeInTheDocument();
  });
});

describe('InvoicesWorkspaceTab — when the delete does not happen', () => {
  it('B. keeps the invoice when its parts are used in maintenance history', async () => {
    const blocked = Object.assign(new Error('blocked'), { code: 'WS002' });
    vi.mocked(maintenanceService.deleteMaintenanceInvoice).mockRejectedValue(blocked);

    await renderArchive();
    await deleteInvoiceA();

    await waitFor(() =>
      expect(toastMock).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'deleteInvoiceFailed',
          description: 'deleteInvoiceBlockedByMaintenance',
          variant: 'destructive',
        }),
      ),
    );
    // Still listed, still cached, and its attachment was never touched.
    expect(screen.getByText('#A-100')).toBeInTheDocument();
    expect(cachedIds()).toEqual(['inv-a', 'inv-b']);
    expect(storageService.removeFile).not.toHaveBeenCalled();
  });

  it('C. never claims success when the database delete fails', async () => {
    vi.mocked(maintenanceService.deleteMaintenanceInvoice).mockRejectedValue(new Error('db down'));

    await renderArchive();
    await deleteInvoiceA();

    await waitFor(() =>
      expect(toastMock).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'deleteInvoiceFailed', variant: 'destructive' }),
      ),
    );
    expect(toastMock).not.toHaveBeenCalledWith(
      expect.objectContaining({ title: 'deleteInvoiceSuccess' }),
    );
    expect(screen.getByText('#A-100')).toBeInTheDocument();
    expect(cachedIds()).toEqual(['inv-a', 'inv-b']);
  });

  it('D. keeps the invoice deleted when only the storage cleanup fails', async () => {
    vi.mocked(storageService.removeFile).mockRejectedValue(new Error('storage unavailable'));

    await renderArchive();
    await deleteInvoiceA();

    // The row was committed as deleted, so an orphaned file must not resurrect it.
    await waitFor(() => expect(screen.queryByText('#A-100')).not.toBeInTheDocument());
    expect(cachedIds()).toEqual(['inv-b']);
    expect(toastMock).toHaveBeenCalledWith(expect.objectContaining({ title: 'deleteInvoiceSuccess' }));
    expect(toastMock).not.toHaveBeenCalledWith(
      expect.objectContaining({ title: 'deleteInvoiceFailed' }),
    );
  });

  it('F. does not fire a second delete while one is in flight', async () => {
    let release: () => void = () => {};
    vi.mocked(maintenanceService.deleteMaintenanceInvoice).mockImplementation(
      (invoiceId) =>
        new Promise<string | null>((resolve) => {
          release = () => {
            serverInvoices = serverInvoices.filter((invoice) => invoice.id !== invoiceId);
            resolve('a.jpg');
          };
        }),
    );

    await renderArchive();
    await deleteInvoiceA();

    const confirmButton = await screen.findByRole('button', { name: 'deleteInvoice' });
    fireEvent.click(confirmButton);
    fireEvent.click(confirmButton);

    expect(maintenanceService.deleteMaintenanceInvoice).toHaveBeenCalledTimes(1);

    release();
    await waitFor(() => expect(screen.queryByText('#A-100')).not.toBeInTheDocument());
  });

  it('hides the delete control without the maintenance delete permission', async () => {
    permissionsMock.can_delete = false;
    await renderArchive();

    expect(screen.queryByRole('button', { name: /deleteInvoice #A-100/ })).not.toBeInTheDocument();
  });
});
