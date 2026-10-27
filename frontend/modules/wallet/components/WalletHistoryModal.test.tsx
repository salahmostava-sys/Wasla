import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ReactAriaRootProvider } from '@app/providers/ReactAriaProvider';
import { LanguageProvider } from '@app/providers/LanguageContext';
import { APP_LANGUAGE_STORAGE_KEY } from '@app/i18n/language';
import WalletHistoryModal from './WalletHistoryModal';

const mocks = vi.hoisted(() => ({
  getEmployeeHistory: vi.fn(),
  deleteTransaction: vi.fn(),
  clearWallet: vi.fn(),
  toast: vi.fn(),
}));

vi.mock('@services/walletService', () => ({ default: mocks }));
vi.mock('@shared/hooks/useAuthQueryGate', () => ({
  useAuthQueryGate: () => ({ enabled: true, userId: 'user-1' }),
  authQueryUserId: (id: string) => id,
}));
vi.mock('@shared/hooks/use-toast', () => ({ useToast: () => ({ toast: mocks.toast }) }));

const employee = { id: 'employee-1', name: 'Test Rider' };
const transaction = { id: 'tx-1', transaction_type: 'collection', transaction_date: '2026-10-10', amount: 150 };

function renderHistory() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter><LanguageProvider><ReactAriaRootProvider>
        <WalletHistoryModal open onOpenChange={vi.fn()} employee={employee} />
      </ReactAriaRootProvider></LanguageProvider></MemoryRouter>
    </QueryClientProvider>,
  );
}

async function openConfirmation(kind: 'transaction' | 'wallet') {
  fireEvent.click(await screen.findByRole('button', { name: kind === 'wallet' ? 'Clear All' : 'Delete Transaction' }));
  return screen.findByRole('alertdialog');
}

describe('wallet history deletion confirmations', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.setItem(APP_LANGUAGE_STORAGE_KEY, 'en');
    mocks.getEmployeeHistory.mockResolvedValue([transaction]);
    mocks.deleteTransaction.mockImplementation(() => Promise.resolve());
    mocks.clearWallet.mockImplementation(() => Promise.resolve());
  });

  it.each(['transaction', 'wallet'] as const)('cancels %s deletion without changing data', async (kind) => {
    renderHistory();
    const confirmation = await openConfirmation(kind);
    fireEvent.click(within(confirmation).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(mocks.deleteTransaction).not.toHaveBeenCalled();
    expect(mocks.clearWallet).not.toHaveBeenCalled();
    expect(screen.getByText('+150')).toBeInTheDocument();
  });

  it.each(['transaction', 'wallet'] as const)('sends one %s deletion, locks confirmation, and refreshes history after success', async (kind) => {
    let finish!: () => void;
    const service = kind === 'wallet' ? mocks.clearWallet : mocks.deleteTransaction;
    service.mockReturnValue(new Promise<void>((resolve) => { finish = resolve; }));
    renderHistory();
    const confirmation = await openConfirmation(kind);
    const confirm = within(confirmation).getByRole('button', { name: kind === 'wallet' ? 'Yes, Clear Wallet' : 'Delete Transaction' });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await waitFor(() => expect(confirm).toBeDisabled());
    expect(within(confirmation).getByRole('button', { name: 'Cancel' })).toBeDisabled();
    fireEvent.keyDown(confirmation, { key: 'Escape' });
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(service).toHaveBeenCalledOnce();
    expect(service).toHaveBeenCalledWith(kind === 'wallet' ? employee.id : transaction.id);
    mocks.getEmployeeHistory.mockResolvedValue([]);
    await act(() => Promise.resolve(finish()));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(await screen.findByText('No transactions recorded for this rider')).toBeInTheDocument();
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: kind === 'wallet' ? 'Wallet cleared successfully' : 'Transaction deleted successfully' }));
  });

  it('keeps a failed deletion available for retry without claiming success', async () => {
    mocks.deleteTransaction.mockRejectedValueOnce(new Error('Service unavailable'));
    renderHistory();
    const confirmation = await openConfirmation('transaction');
    fireEvent.click(within(confirmation).getByRole('button', { name: 'Delete Transaction' }));
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ variant: 'destructive', description: 'Service unavailable' })));
    expect(screen.getByText('+150')).toBeInTheDocument();
    const retry = within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete Transaction' });
    await waitFor(() => expect(retry).toBeEnabled());
    fireEvent.click(retry);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(mocks.deleteTransaction).toHaveBeenCalledTimes(2);
  });
});
