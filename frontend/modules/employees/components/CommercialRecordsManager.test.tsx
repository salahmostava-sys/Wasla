import type { ReactNode } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import type { CommercialRecordItem } from '@services/commercialRecordService';
import { CommercialRecordsManager } from './CommercialRecordsManager';

const mocks = vi.hoisted(() => ({
  deleteRecord: vi.fn(),
  refetch: vi.fn(),
  toast: vi.fn(),
}));

const managedRecord: CommercialRecordItem = {
  id: 'rec-1',
  name: 'سجل الزراعي',
  registration_number: '7000000001',
  residency_renewal_monthly_cost: 800,
  residency_renewal_cost_period: 'monthly',
  usage_count: 2,
  source: 'managed',
};

vi.mock('@services/commercialRecordService', () => ({
  commercialRecordService: {
    deleteRecord: mocks.deleteRecord,
    createRecord: vi.fn(),
    updateRecord: vi.fn(),
  },
}));
vi.mock('@shared/hooks/useCommercialRecords', () => ({
  useCommercialRecords: () => ({
    records: [managedRecord],
    isLoading: false,
    tableAvailable: true,
    refetch: mocks.refetch,
  }),
}));
vi.mock('@shared/hooks/use-toast', () => ({ useToast: () => ({ toast: mocks.toast }) }));

let client: QueryClient;
function wrapper({ children }: Readonly<{ children: ReactNode }>) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe('CommercialRecordsManager delete confirmation', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    mocks.deleteRecord.mockResolvedValue(undefined);
    mocks.refetch.mockResolvedValue(undefined);
    await i18n.changeLanguage('ar');
  });

  it('deletes a managed record only after confirming in the app dialog', async () => {
    const confirmSpy = vi.spyOn(globalThis, 'confirm');
    render(<CommercialRecordsManager open onClose={vi.fn()} />, { wrapper });

    fireEvent.click(screen.getByRole('button', { name: 'حذف سجل الزراعي' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent(i18n.t('confirmCommercialRecordDeleteDescription', { name: 'سجل الزراعي' }));

    fireEvent.click(within(dialog).getByRole('button', { name: i18n.t('cancel') }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(mocks.deleteRecord).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'حذف سجل الزراعي' }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: i18n.t('confirmDeleteAction') }));
    await waitFor(() => expect(mocks.deleteRecord).toHaveBeenCalledTimes(1));
    expect(mocks.deleteRecord).toHaveBeenCalledWith('rec-1');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(confirmSpy).not.toHaveBeenCalled();
    confirmSpy.mockRestore();
  });
});
