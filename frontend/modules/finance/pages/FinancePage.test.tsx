import i18n from '@app/i18n';
import { format } from 'date-fns';
import { ar } from 'date-fns/locale';
import { fireEvent, render, screen, waitFor, within, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import type { Session } from '@supabase/supabase-js';
import type { ReactNode } from 'react';
import { AuthProvider } from '@app/providers/AuthContext';
import { TemporalProvider } from '@app/providers/TemporalContext';
import { Toaster, toast } from '@shared/components/ui/sonner';
import { financeService, type FinanceTransaction } from '@services/financeService';
import { permissionsService } from '@services/permissionsService';
import { UndoProvider } from '@shared/context/UndoContext';
import FinancePage from './FinancePage';

const session: Session = {
  access_token: 'fixture', refresh_token: 'fixture', token_type: 'bearer', expires_in: 3600,
  user: { id: 'finance-user', aud: 'authenticated', created_at: '2026-10-01T00:00:00Z', app_metadata: {}, user_metadata: {} },
};
// Replace persistence/authentication services; keep the page, hooks, query cache and providers real.
vi.mock('@services/authService', () => ({ authService: {
  getSession: vi.fn(() => Promise.resolve(session)), fetchUserRole: vi.fn().mockResolvedValue('finance'),
  fetchIsActive: vi.fn().mockResolvedValue(true), fetchIsSuperAdmin: vi.fn().mockResolvedValue(false),
  onAuthStateChange: vi.fn(() => ({ unsubscribe: vi.fn() })),
  subscribeToProfileActiveChanges: vi.fn(() => ({ unsubscribe: vi.fn() })),
  removeRealtimeChannel: vi.fn(), signOut: vi.fn(() => Promise.resolve()),
} }));
vi.mock('@services/permissionsService', () => ({ permissionsService: {
  getUserPermissions: vi.fn(() => Promise.resolve({ treasury: { can_view: false, can_edit: true, can_delete: true } })),
} }));
vi.mock('@services/financeService', () => ({ financeService: {
  getMonthlySummary: vi.fn(), getByMonth: vi.fn(), getPlatformStats: vi.fn().mockResolvedValue(null),
  create: vi.fn(), carryOverExpenses: vi.fn(), delete: vi.fn(),
} }));
vi.mock('@services/treasuryService', () => ({ treasuryService: {
  getAccounts: () => Promise.resolve([]), getApps: () => Promise.resolve([]), getCategories: () => Promise.resolve([]),
  getAccountBalances: () => Promise.resolve([]), getTransactions: () => Promise.resolve([]),
} }));
const transaction: FinanceTransaction = {
  id: 'tx-1', type: 'revenue', category: 'إيرادات', description: 'تسوية أكتوبر', amount: 125,
  month_year: '2026-10', date: '2026-10-06', is_auto: false, reference_type: null,
  reference_id: null, notes: null, created_at: '2026-10-06T00:00:00Z',
};
let storedTransactions: FinanceTransaction[];
let queryClient: QueryClient;
function CurrentFinanceUrl() {
  const location = useLocation();
  return <output aria-label="Current finance URL">{location.pathname}{location.search}</output>;
}
function RoutedApp({ initialEntry, children }: Readonly<{ initialEntry: string; children: ReactNode }>) {
  return <QueryClientProvider client={queryClient}><MemoryRouter initialEntries={[initialEntry]}><AuthProvider>
    {children}
  </AuthProvider></MemoryRouter></QueryClientProvider>;
}
function AppState({ children }: Readonly<{ children: ReactNode }>) {
  return <TemporalProvider><UndoProvider>{children}</UndoProvider></TemporalProvider>;
}
async function renderFinance(initialEntry = '/finance', waitForMonthly = true) {
  render(<RoutedApp initialEntry={initialEntry}><AppState>
    <FinancePage /><Toaster /><CurrentFinanceUrl />
  </AppState></RoutedApp>);
  if (waitForMonthly) await screen.findByText('تسوية أكتوبر');
  else await screen.findByRole('tab', { name: 'ملخص البنود' });
}
function requestDeletion() {
  fireEvent.click(screen.getByRole('button', { name: 'حذف' }));
  return screen.getByRole('dialog', { name: 'حذف الحركة المالية؟' });
}
describe('monthly finance actions', () => {
  beforeEach(async () => {
    // The fixtures are October 2026 rows, so the page must open on that month whatever
    // today's date is.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 9, 15, 12));
    await i18n.changeLanguage('ar');
    vi.clearAllMocks();
    vi.mocked(permissionsService.getUserPermissions).mockResolvedValue({ treasury: { can_view: false, can_edit: true, can_delete: true } });
    vi.stubGlobal('matchMedia', (media: string) => ({
      media, matches: false, onchange: null, addListener: vi.fn(), removeListener: vi.fn(),
      addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(() => true),
    }));
    storedTransactions = [{ ...transaction }];
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    vi.mocked(financeService.getMonthlySummary).mockImplementation(() => {
      const revenue = storedTransactions.reduce((total, item) => total + item.amount, 0);
      return Promise.resolve({ revenue, expenses: 0, balance: revenue, transactions: [...storedTransactions] });
    });
    vi.mocked(financeService.delete).mockImplementation(id => {
      storedTransactions = storedTransactions.filter(item => item.id !== id);
      return Promise.resolve();
    });
    vi.mocked(financeService.create).mockReset();
    vi.mocked(financeService.create).mockImplementation(input => {
      const created = { ...transaction, ...input, id: 'tx-2' };
      storedTransactions.push(created);
      return Promise.resolve({ ...created, created_by: session.user.id, updated_at: transaction.created_at });
    });
  });
  afterEach(() => { queryClient.clear(); toast.dismiss(); vi.unstubAllGlobals(); vi.useRealTimers(); });

  it('UX-12 restores the category-summary tab from a shared finance URL', async () => {
    await renderFinance('/finance?tab=category-summary', false);

    expect(screen.getByRole('tab', { name: 'ملخص البنود' })).toHaveAttribute('aria-selected', 'true');
  });

  it('UX-12 records a selected finance tab in the URL without losing other parameters', async () => {
    await renderFinance('/finance?search=October');

    fireEvent.click(screen.getByRole('tab', { name: 'ملخص البنود' }));

    await waitFor(() => {
      const url = new URL(screen.getByLabelText('Current finance URL').textContent ?? '', 'https://wasla.test');
      expect(url.searchParams.get('tab')).toBe('category-summary');
      expect(url.searchParams.get('search')).toBe('October');
    });
  });

  it('reports an atomic RPC failure without partially copying expenses', async () => {
    storedTransactions = [
      { ...transaction, id: 'expense-1', type: 'expense', category: 'مصاريف', amount: 100 },
      { ...transaction, id: 'expense-2', type: 'expense', category: 'مصاريف', description: 'إيجار نوفمبر', amount: 200 },
    ];
    vi.mocked(financeService.getByMonth).mockResolvedValue([]);
    vi.mocked(financeService.carryOverExpenses).mockRejectedValueOnce(new Error('network failed'));
    const errorToast = vi.spyOn(toast, 'error');
    await renderFinance();
    fireEvent.click(screen.getByRole('button', { name: /ترحيل/ }));
    await waitFor(() => expect(financeService.carryOverExpenses).toHaveBeenCalledWith('2026-10', expect.any(String)));
    await waitFor(() => expect(errorToast).toHaveBeenCalledWith('فشل الترحيل', expect.objectContaining({ description: i18n.t('financeCarryOverRetry') })));
    expect(financeService.create).not.toHaveBeenCalled();
  });

  it('carry over trusts the RPC result', async () => {
    storedTransactions = [{ ...transaction, id: 'expense-1', type: 'expense', category: 'مصاريف' }];
    vi.mocked(financeService.carryOverExpenses).mockResolvedValue(0);
    const successToast = vi.spyOn(toast, 'success');
    await renderFinance();
    fireEvent.click(screen.getByRole('button', { name: /ترحيل/ }));
    await waitFor(() => expect(financeService.carryOverExpenses).toHaveBeenCalledTimes(1));
    expect(financeService.getByMonth).not.toHaveBeenCalled();
    expect(successToast).not.toHaveBeenCalled();
    expect(financeService.create).not.toHaveBeenCalled();
  });

  it('always sends the Arabic month label to the carry-over RPC, even in English', async () => {
    await i18n.changeLanguage('en');
    storedTransactions = [{ ...transaction, id: 'expense-1', type: 'expense', category: 'مصاريف' }];
    vi.mocked(financeService.carryOverExpenses).mockResolvedValue(0);
    await renderFinance();
    fireEvent.click(screen.getByRole('button', { name: /carry/i }));
    const arabicLabel = format(new Date('2026-10-01'), 'MMMM yyyy', { locale: ar });
    await waitFor(() => expect(financeService.carryOverExpenses).toHaveBeenCalledWith('2026-10', arabicLabel));
  });

  it('a failed add shows an error and does not throw', async () => {
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    vi.mocked(financeService.create).mockRejectedValueOnce(new Error('insert failed'));
    const errorToast = vi.spyOn(toast, 'error');
    await renderFinance();
    fireEvent.change(screen.getAllByPlaceholderText('0')[0], { target: { value: '175' } });
    fireEvent.click(screen.getByRole('button', { name: 'إضافة إيراد' }));
    await waitFor(() => expect(errorToast).toHaveBeenCalled());
    await new Promise(resolve => setTimeout(resolve, 0));
    process.off('unhandledRejection', unhandled);
    expect(unhandled).not.toHaveBeenCalled();
    // the draft is kept so the user can retry
    expect(screen.getAllByPlaceholderText('0')[0]).toHaveValue(175);
  });

  it('delegates missing expenses to the atomic RPC once', async () => {
    storedTransactions = [{ ...transaction, id: 'expense-1', type: 'expense', category: 'مصاريف' }];
    vi.mocked(financeService.getByMonth).mockResolvedValue([]);
    vi.mocked(financeService.carryOverExpenses).mockResolvedValue(1);
    const targetKey = ['finance', session.user.id, '2026-11'];
    queryClient.setQueryData(targetKey, { transactions: [] });
    await renderFinance();
    fireEvent.click(screen.getByRole('button', { name: /ترحيل/ }));
    await waitFor(() => expect(financeService.carryOverExpenses).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(queryClient.getQueryState(targetKey)?.isInvalidated).toBe(true));
    expect(financeService.create).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByText('تم ترحيل 1 مصروف')).toBeInTheDocument());
  });

  it.each([false, true])('keeps treasury tabs aligned with view permission %s', async canView => {
    vi.mocked(permissionsService.getUserPermissions).mockResolvedValue({ treasury: { can_view: canView, can_edit: true, can_delete: true } });
    await renderFinance();
    expect(screen.getByRole('tab', { name: 'ملخص البنود' })).toBeInTheDocument();
    const treasury = screen.queryByRole('tab', { name: 'حركة الخزينة والعهد' });
    const settings = screen.queryByRole('tab', { name: 'إعدادات الحسابات' });
    if (canView) {
      expect(treasury).toBeInTheDocument();
      expect(settings).toBeInTheDocument();
    } else {
      expect(treasury).not.toBeInTheDocument();
      expect(settings).not.toBeInTheDocument();
    }
  });

  it('leaves the transaction intact when deletion is cancelled', async () => {
    await renderFinance();
    const confirmation = requestDeletion();
    expect(confirmation).toHaveTextContent('تسوية أكتوبر');
    fireEvent.click(within(confirmation).getByRole('button', { name: 'إلغاء' }));
    expect(screen.queryByRole('dialog', { name: 'حذف الحركة المالية؟' })).not.toBeInTheDocument();
    expect(screen.getByText('تسوية أكتوبر')).toBeInTheDocument();
    expect(storedTransactions).toEqual([transaction]);
  });

  it('locks the confirmation while deleting and removes the row after success', async () => {
    let completeDeletion: (() => void) | undefined;
    vi.mocked(financeService.delete).mockImplementation(id => new Promise<void>(resolve => {
      completeDeletion = () => { storedTransactions = storedTransactions.filter(item => item.id !== id); resolve(); };
    }));
    await renderFinance();
    const confirmation = requestDeletion();
    fireEvent.click(within(confirmation).getByRole('button', { name: 'تأكيد الحذف' }));
    await waitFor(() => expect(within(confirmation).getByRole('button', { name: 'جارٍ الحذف…' })).toBeDisabled());
    expect(within(confirmation).getByRole('button', { name: 'إلغاء' })).toBeDisabled();
    fireEvent.keyDown(confirmation, { key: 'Escape' });
    expect(confirmation).toBeInTheDocument();
    expect(storedTransactions).toEqual([transaction]);
    await act(() => { if (!completeDeletion) throw new Error('Deletion was not started'); completeDeletion(); return Promise.resolve(); });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'حذف الحركة المالية؟' })).not.toBeInTheDocument());
    await waitFor(() => expect(screen.queryByText('تسوية أكتوبر')).not.toBeInTheDocument());
    expect(await screen.findByText('تم الحذف')).toBeInTheDocument();
  });

  it('shows a deletion failure, retains the row and allows a successful retry', async () => {
    vi.mocked(financeService.delete).mockRejectedValueOnce(new Error('تعذر الاتصال بالخادم'));
    await renderFinance();
    const confirmation = requestDeletion();
    fireEvent.click(within(confirmation).getByRole('button', { name: 'تأكيد الحذف' }));
    expect(await screen.findByText(/تعذر الاتصال بالخادم/)).toBeInTheDocument();
    await waitFor(() => expect(within(confirmation).getByRole('button', { name: 'تأكيد الحذف' })).toBeEnabled());
    expect(confirmation).toHaveTextContent('تسوية أكتوبر');
    expect(storedTransactions).toEqual([transaction]);
    fireEvent.click(within(confirmation).getByRole('button', { name: 'تأكيد الحذف' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'حذف الحركة المالية؟' })).not.toBeInTheDocument());
    await waitFor(() => expect(screen.queryByText('تسوية أكتوبر')).not.toBeInTheDocument());
  });

  it.each(['0', ''])('P10 retains an invalid amount editor (%j) and explains the required positive value', async value => {
    await renderFinance();
    fireEvent.click(screen.getByRole('button', { name: /125/ }));
    const editor = screen.getAllByRole('spinbutton').find((input) => (input as HTMLInputElement).value === '125');
    expect(editor).toBeDefined();
    fireEvent.change(editor!, { target: { value } });
    fireEvent.blur(editor!);
    expect(editor).toBeInTheDocument();
    expect(await screen.findByText(new RegExp(i18n.t('pageUiPositiveAmountRequired')))).toBeInTheDocument();
  });

  it('distinguishes revenue and expense add controls and displays the created revenue', async () => {
    await renderFinance();
    const revenue = screen.getByRole('button', { name: 'إضافة إيراد' });
    expect(revenue).toBeDisabled();
    expect(screen.getByRole('button', { name: 'إضافة مصروف' })).toBeDisabled();
    fireEvent.change(screen.getAllByPlaceholderText('0')[0], { target: { value: '175' } });
    fireEvent.click(revenue);
    await waitFor(() => expect(storedTransactions).toHaveLength(2));
    expect(storedTransactions[1]).toMatchObject({ type: 'revenue', amount: 175 });
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'حذف' })).toHaveLength(2));
  });

  it('uses English confirmation and direction while preserving cancellation and stored descriptions', async () => {
    await i18n.changeLanguage('en');
    await renderFinance();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete this transaction?' });
    expect(dialog).toHaveAttribute('dir', 'ltr');
    expect(dialog).toHaveTextContent('تسوية أكتوبر');
    expect(dialog).toHaveTextContent('This cannot be undone.');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(storedTransactions).toEqual([transaction]);
    expect(financeService.delete).not.toHaveBeenCalled();
  });

  it('creates the same financial payload in English, including cents and the persisted category', async () => {
    await i18n.changeLanguage('en');
    await renderFinance();
    fireEvent.change(screen.getAllByPlaceholderText('0')[0], { target: { value: '123.45' } });
    fireEvent.change(screen.getByPlaceholderText('Revenue description...'), { target: { value: 'October adjustment' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add revenue' }));
    await waitFor(() => expect(financeService.create).toHaveBeenCalledWith(expect.objectContaining({
      type: 'revenue', category: 'إيرادات', amount: 123.45, description: 'October adjustment',
    })));
    expect(await screen.findByText('October adjustment')).toBeInTheDocument();
    expect(await screen.findByText('Transaction added successfully')).toBeInTheDocument();
  });

  it('translates dynamically named platform recommendations without changing profit calculations', async () => {
    await i18n.changeLanguage('en');
    vi.mocked(financeService.getPlatformStats).mockResolvedValue({ platforms: [
      { appId: 'alpha', name: 'Alpha', revenue: 1000, salary: 750, orders: 100 },
      { appId: 'beta', name: 'Beta', revenue: 300, salary: 350, orders: 50 },
    ], totalSalaries: 1100 });
    await renderFinance();
    expect(await screen.findByText('Profit 25%')).toBeInTheDocument();
    expect(screen.getByText('Focus on Alpha and review costs for Beta')).toBeInTheDocument();
    expect(screen.getByText(/Average revenue\/order: 10\.00/)).toHaveTextContent('Salary cost/order: 7.50');
    expect(screen.getByText('Beta')).toBeInTheDocument();
    expect(storedTransactions).toEqual([transaction]);
  });
});
