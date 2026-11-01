import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '@app/providers/LanguageContext';
import { ReactAriaRootProvider } from '@app/providers/ReactAriaProvider';
import { APP_LANGUAGE_STORAGE_KEY } from '@app/i18n/language';
import WalletPage from './WalletPage';

// Auth and wallet I/O are boundaries; keep queries, page state and dialogs real.
vi.mock('@shared/hooks/useAuthQueryGate', () => ({
  authQueryUserId: () => 'wallet-operator',
  useAuthQueryGate: () => ({ enabled: true, userId: 'wallet-operator' }),
}));
vi.mock('@services/walletService', () => ({
  default: {
    getWalletBalances: () => Promise.resolve([
      { employee_id: 'ahmad', employee_name: 'Ahmad Al-Sayed', employee_status: 'active', balance: 500 },
      { employee_id: 'khaled', employee_name: 'Khaled Hassan', employee_status: 'active', balance: 350 },
    ]),
    getEmployeeHistory: () => Promise.resolve([]),
  },
}));

describe('UX-01 wallet draft isolation', () => {
  beforeEach(() => {
    localStorage.setItem(APP_LANGUAGE_STORAGE_KEY, 'en');
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 9, 28, 12));
    vi.stubGlobal('ResizeObserver', class {
      observe = () => { /* layout is not measured in jsdom */ };
      unobserve = () => { /* nothing to release */ };
      disconnect = () => { /* nothing to release */ };
    });
  });

  afterEach(() => {
    localStorage.removeItem(APP_LANGUAGE_STORAGE_KEY);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each([
    { scenario: 'another employee', employee: 'Khaled Hassan', action: 'Record Cash', title: 'Record Cash Collection - Khaled Hassan' },
    { scenario: 'another transaction type', employee: 'Ahmad Al-Sayed', action: 'Top Up Wallet', title: 'Record Wallet Top Up - Ahmad Al-Sayed' },
  ])('does not carry a cancelled draft into $scenario', async ({ employee, action, title }) => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <LanguageProvider><ReactAriaRootProvider><WalletPage /></ReactAriaRootProvider></LanguageProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const firstRow = await screen.findByRole('row', { name: /Ahmad Al-Sayed/u });
    fireEvent.click(within(firstRow).getByRole('button', { name: 'Record Cash' }));
    fireEvent.change(await screen.findByLabelText('Amount (SAR)'), { target: { value: '175.5' } });
    fireEvent.change(screen.getByLabelText('Notes (Optional)'), { target: { value: 'Ahmad branch collection' } });
    fireEvent.keyDown(screen.getByRole('spinbutton', { name: /day/iu }), { key: 'ArrowDown' });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    const nextRow = screen.getByRole('row', { name: new RegExp(employee, 'u') });
    fireEvent.click(within(nextRow).getByRole('button', { name: action }));
    const nextDialog = await screen.findByRole('dialog', { name: title });

    expect(within(nextDialog).getByLabelText('Amount (SAR)')).toHaveValue(null);
    expect(within(nextDialog).getByLabelText('Notes (Optional)')).toHaveValue('');
    expect(within(nextDialog).getByRole('spinbutton', { name: /day/iu })).toHaveAttribute('aria-valuenow', '28');
    queryClient.clear();
  });
});
