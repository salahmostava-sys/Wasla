import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryBuilder, type MockQueryResult } from '@shared/test/mocks/supabaseClientMock';

const boundary = vi.hoisted(() => ({
  tables: {} as Record<string, MockQueryResult>,
  from: vi.fn(),
  getUser: vi.fn(),
  getSession: vi.fn(),
  rpc: vi.fn(),
  auth: { user: { id: 'request-budget-user' }, session: { access_token: 'token' }, authLoading: false },
  setLang: vi.fn(),
}));

vi.mock('@services/supabase/client', () => ({
  supabase: {
    from: boundary.from,
    auth: { getUser: boundary.getUser, getSession: boundary.getSession },
    rpc: boundary.rpc,
    channel: () => {
      const channel = { on: () => channel, subscribe: () => channel };
      return channel;
    },
    removeChannel: () => Promise.resolve('ok'),
  },
}));
vi.mock('@app/providers/AuthContext', () => ({ useAuth: () => boundary.auth }));
vi.mock('@app/providers/LanguageContext', () => ({
  useLanguage: () => ({ lang: 'ar', setLang: boundary.setLang }),
}));
vi.mock('@shared/context/UndoContext', () => ({ useUndo: () => ({ registerAction: vi.fn() }) }));

import { SystemSettingsProvider, useSystemSettings } from '@app/providers/SystemSettingsContext';
import { useSalaryData } from '@modules/salaries/hooks/useSalaryData';
import { salaryQueryKeys } from '@modules/salaries/lib/queryKeys';
import { useTreasury } from '@modules/finance/hooks/useTreasury';
import { useCompanyBranding } from './useCompanyBranding';

function setupQueryClient() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 5 * 60_000, gcTime: Infinity } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, wrapper };
}

const reads = (table: string) => boundary.from.mock.calls.filter(([name]) => name === table).length;

describe('network request budgets', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const key of Object.keys(boundary.tables)) delete boundary.tables[key];
    boundary.from.mockImplementation((table: string) =>
      createQueryBuilder(boundary.tables[table] ?? { data: [], error: null }),
    );
    boundary.getUser.mockResolvedValue({ data: { user: boundary.auth.user }, error: null });
    boundary.getSession.mockResolvedValue({ data: { session: boundary.auth.session }, error: null });
    boundary.rpc.mockResolvedValue({ data: [], error: null });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('reuses salary sources when preview arrives and refreshes them when context changes', async () => {
    boundary.tables.apps = { data: [{ id: 'app-1', name: 'Delivery', salary_schemes: null }], error: null };
    boundary.tables.advances = { data: [{ id: 'advance-1', employee_id: 'employee-1' }], error: null };
    let resolvePreview!: (response: Response) => void;
    const fetchMock = vi.fn(() => new Promise<Response>((resolve) => { resolvePreview = resolve; }));
    vi.stubGlobal('fetch', fetchMock);
    const { client, wrapper } = setupQueryClient();
    const { result, unmount } = renderHook(() => useSalaryData({
      selectedMonth: '2026-03', salariesDraftKey: 'request-budget-draft',
    }), { wrapper });

    await waitFor(() => expect(result.current.appNameToId.Delivery).toBe('app-1'));
    expect(result.current.isRefreshingPreview).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(reads('pricing_rules')).toBe(1);
    expect(reads('advance_installments')).toBe(2);
    expect(reads('salary_drafts')).toBe(1);
    expect(boundary.getUser).toHaveBeenCalledTimes(1);
    expect(reads('daily_orders')).toBe(1);
    expect(reads('attendance')).toBe(1);
    expect(reads('daily_shifts')).toBe(0);
    // One paginated salary-record read; sheet_snapshot is selected directly.
    expect(reads('salary_records')).toBe(1);

    await act(async () => resolvePreview(new Response(JSON.stringify({ data: [] }))));
    await waitFor(() => expect(result.current.isRefreshingPreview).toBe(false));
    expect(reads('pricing_rules')).toBe(1);
    expect(reads('advance_installments')).toBe(2);
    expect(reads('salary_drafts')).toBe(1);
    expect(boundary.getUser).toHaveBeenCalledTimes(1);

    boundary.tables.apps = { data: [{ id: 'app-2', name: 'Updated', salary_schemes: null }], error: null };
    await act(async () => {
      await client.invalidateQueries({ queryKey: salaryQueryKeys.context(boundary.auth.user.id, '2026-03') });
    });
    await waitFor(() => expect(result.current.appNameToId.Updated).toBe('app-2'));
    expect(reads('pricing_rules')).toBe(2);
    expect(reads('advance_installments')).toBe(4);
    expect(reads('salary_drafts')).toBe(2);
    expect(boundary.getUser).toHaveBeenCalledTimes(2);
    unmount();
    client.clear();
  });

  it('shares system settings between the app shell and document branding, including refresh', async () => {
    boundary.tables.system_settings = {
      data: { id: 'settings-1', project_name_ar: 'شركة التوصيل', default_language: 'ar' }, error: null,
    };
    const { client, wrapper: QueryWrapper } = setupQueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryWrapper><SystemSettingsProvider>{children}</SystemSettingsProvider></QueryWrapper>
    );
    const { result, unmount } = renderHook(() => ({
      shell: useSystemSettings(), documents: useCompanyBranding(),
    }), { wrapper });

    await waitFor(() => expect(result.current.documents.loading).toBe(false));
    expect(result.current.shell.projectName).toBe('شركة التوصيل');
    expect(result.current.documents.branding.nameAr).toBe('شركة التوصيل');
    expect(reads('system_settings')).toBe(1);

    boundary.tables.system_settings = {
      data: { id: 'settings-1', project_name_ar: 'اسم جديد', default_language: 'ar' }, error: null,
    };
    await act(async () => { await result.current.shell.refresh(); });
    await waitFor(() => expect(result.current.documents.branding.nameAr).toBe('اسم جديد'));
    expect(result.current.shell.projectName).toBe('اسم جديد');
    expect(reads('system_settings')).toBe(2);
    unmount();
    client.clear();
  });

  it('shares treasury account reads and recalculates balances after invalidation', async () => {
    boundary.tables.treasury_accounts = {
      data: [{ id: 'account-1', name: 'Bank', initial_balance: 100, type: 'bank' }], error: null,
    };
    // Balances come from the ledger-totals RPC (20261106100200); the ledger table is not read.
    const totalsCalls = () => boundary.rpc.mock.calls.filter(([name]) => name === 'get_treasury_account_totals').length;
    boundary.rpc.mockImplementation(async (name: string) => (name === 'get_treasury_account_totals'
      ? { data: [{ account_id: 'account-1', total_in: 25, total_out: 0 }], error: null }
      : { data: [], error: null }));
    const { client, wrapper } = setupQueryClient();
    const { result, unmount } = renderHook(() => useTreasury('', ''), { wrapper });
    await waitFor(() => expect(result.current.balances?.[0]?.current_balance).toBe(125));
    expect(reads('treasury_accounts')).toBe(1);
    expect(totalsCalls()).toBe(1);
    expect(reads('treasury_transactions')).toBe(0);

    boundary.tables.treasury_accounts = {
      data: [{ id: 'account-1', name: 'Bank', initial_balance: 200, type: 'bank' }], error: null,
    };
    await act(async () => {
      await client.invalidateQueries({ queryKey: ['treasury_accounts', boundary.auth.user.id] });
      await client.invalidateQueries({ queryKey: ['treasury_balances', boundary.auth.user.id] });
    });
    await waitFor(() => expect(result.current.balances?.[0]?.current_balance).toBe(225));
    expect(reads('treasury_accounts')).toBe(2);
    expect(totalsCalls()).toBe(2);
    expect(reads('treasury_transactions')).toBe(0);
    unmount();
    client.clear();
  });
});
