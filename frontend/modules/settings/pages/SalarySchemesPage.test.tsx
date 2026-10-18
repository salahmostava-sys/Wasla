import type { ReactNode } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import SalarySchemes from './SalarySchemesPage';

const mocks = vi.hoisted(() => ({
  getSchemes: vi.fn(),
  getTiers: vi.fn(),
  getSnapshots: vi.fn(),
  deleteSnapshot: vi.fn(),
  getActiveWithScheme: vi.fn(),
  assignScheme: vi.fn(),
  toast: vi.fn(),
}));

vi.mock('@services/salarySchemeService', () => ({
  salarySchemeService: {
    getSchemes: mocks.getSchemes,
    getTiers: mocks.getTiers,
    getSnapshots: mocks.getSnapshots,
    deleteSnapshot: mocks.deleteSnapshot,
    upsertSnapshot: vi.fn(),
    updateSchemeStatus: vi.fn(),
  },
}));
vi.mock('@services/appService', () => ({
  appService: {
    getActiveWithScheme: mocks.getActiveWithScheme,
    assignScheme: mocks.assignScheme,
  },
}));
vi.mock('@shared/hooks/use-toast', () => ({ useToast: () => ({ toast: mocks.toast }) }));
vi.mock('@shared/hooks/usePermissions', () => ({
  usePermissions: () => ({ permissions: { can_view: true, can_edit: true, can_delete: true } }),
}));
vi.mock('@shared/hooks/useAuthQueryGate', () => ({
  useAuthQueryGate: () => ({ enabled: true, userId: 'user-1' }),
  authQueryUserId: (id: string | null | undefined) => id ?? '',
}));

const year = new Date().getFullYear();
const pinnedMonth = `${Math.min(2030, Math.max(2025, year))}-01`;

let client: QueryClient;
function wrapper({ children }: Readonly<{ children: ReactNode }>) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe('SalarySchemesPage removal confirmation', () => {
  let confirmSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    vi.clearAllMocks();
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await i18n.changeLanguage('ar');
    mocks.getSchemes.mockResolvedValue([{ id: 'scheme-1', name: 'سكيمة جاهز', status: 'active', scheme_type: 'order_based' }]);
    mocks.getTiers.mockResolvedValue([{ scheme_id: 'scheme-1', from_orders: 1, to_orders: 100, price_per_order: 5, tier_type: 'total_multiplier' }]);
    mocks.getSnapshots.mockResolvedValue([{ scheme_id: 'scheme-1', month_year: pinnedMonth }]);
    mocks.getActiveWithScheme.mockResolvedValue([{ id: 'app-1', name: 'جاهز', scheme_id: 'scheme-1' }]);
    mocks.deleteSnapshot.mockResolvedValue(undefined);
    mocks.assignScheme.mockResolvedValue(undefined);
    confirmSpy = vi.spyOn(globalThis, 'confirm');
  });

  afterEach(() => {
    expect(confirmSpy).not.toHaveBeenCalled();
    confirmSpy.mockRestore();
  });

  it('unpins a snapshot month only after confirming in the app dialog', async () => {
    render(<SalarySchemes />, { wrapper });

    const pinnedButton = await screen.findByTitle(i18n.t('pageUiUnpinMonthHint'));
    fireEvent.click(pinnedButton);
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent(i18n.t('confirmSnapshotUnpinTitle'));
    expect(mocks.deleteSnapshot).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole('button', { name: i18n.t('cancel') }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(mocks.deleteSnapshot).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTitle(i18n.t('pageUiUnpinMonthHint')));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: i18n.t('confirmSnapshotUnpinAction') }));
    await waitFor(() => expect(mocks.deleteSnapshot).toHaveBeenCalledTimes(1));
    expect(mocks.deleteSnapshot).toHaveBeenCalledWith('scheme-1', pinnedMonth);
  });

  it('unlinks a platform only after confirming in the app dialog', async () => {
    render(<SalarySchemes />, { wrapper });

    fireEvent.click(await screen.findByRole('button', { name: i18n.t('pageUiRemoveApp') }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent(i18n.t('confirmUnlinkAppDescription', { name: 'جاهز' }));

    fireEvent.click(within(dialog).getByRole('button', { name: i18n.t('cancel') }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(mocks.assignScheme).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: i18n.t('pageUiRemoveApp') }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: i18n.t('confirmUnlinkAppAction') }));
    await waitFor(() => expect(mocks.assignScheme).toHaveBeenCalledTimes(1));
    expect(mocks.assignScheme).toHaveBeenCalledWith('app-1', null);
  });
});
