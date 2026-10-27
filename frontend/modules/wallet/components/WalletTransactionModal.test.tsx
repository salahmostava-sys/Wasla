import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ReactAriaRootProvider } from '@app/providers/ReactAriaProvider';
import { LanguageProvider } from '@app/providers/LanguageContext';
import { APP_LANGUAGE_STORAGE_KEY } from '@app/i18n/language';
import WalletTransactionModal from './WalletTransactionModal';

const mocks = vi.hoisted(() => ({
  addTransaction: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock('@services/walletService', () => ({
  default: {
    addTransaction: mocks.addTransaction,
  },
}));

vi.mock('@shared/components/ui/sonner', () => ({
  toast: {
    success: mocks.toastSuccess,
    error: mocks.toastError,
  },
}));

const employee = { id: 'employee-1', name: 'Test Rider' };

function renderModal(onSuccess = vi.fn()) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { retry: false, gcTime: Infinity },
    },
  });

  const result = render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <LanguageProvider>
          <ReactAriaRootProvider>
            <WalletTransactionModal
              open
              onOpenChange={vi.fn()}
              employee={employee}
              type="collection"
              onSuccess={onSuccess}
            />
          </ReactAriaRootProvider>
        </LanguageProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );

  return { ...result, queryClient };
}

async function submitTransaction(amount = '150.5') {
  fireEvent.change(await screen.findByLabelText('Amount (SAR)'), {
    target: { value: amount },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Record Cash' }));
}

describe('WalletTransactionModal', () => {
  beforeEach(() => {
    localStorage.setItem(APP_LANGUAGE_STORAGE_KEY, 'en');
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 6, 28, 12, 0, 0));
    mocks.addTransaction.mockResolvedValue({
      id: 'transaction-1',
      employee_id: employee.id,
      transaction_type: 'collection',
      amount: 150.5,
      transaction_date: '2026-07-28',
      notes: null,
      created_at: '2026-07-28T12:00:00Z',
    });
  });

  afterEach(() => {
    localStorage.removeItem(APP_LANGUAGE_STORAGE_KEY);
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('submits a changed HeroUI date as an exact date-only service value', async () => {
    const { queryClient } = renderModal();

    fireEvent.keyDown(await screen.findByRole('spinbutton', { name: /day/i }), {
      key: 'ArrowDown',
    });
    await submitTransaction();

    await waitFor(() => {
      expect(mocks.addTransaction).toHaveBeenCalledWith({
        employee_id: employee.id,
        transaction_type: 'collection',
        amount: 150.5,
        transaction_date: '2026-07-27',
        notes: null,
      });
    });

    queryClient.clear();
  });

  it('preserves the existing reset and success callback after saving', async () => {
    const onSuccess = vi.fn();
    const { queryClient } = renderModal(onSuccess);

    fireEvent.change(await screen.findByLabelText('Notes (Optional)'), {
      target: { value: 'Collected at branch' },
    });
    await submitTransaction('200');

    await waitFor(() => expect(onSuccess).toHaveBeenCalledOnce());

    expect(screen.getByLabelText('Amount (SAR)')).toHaveValue(null);
    expect(screen.getByLabelText('Notes (Optional)')).toHaveValue('');
    expect(mocks.toastSuccess).toHaveBeenCalledOnce();

    queryClient.clear();
  });

  it('keeps the calendar overlay reachable while the dialog is open', async () => {
    const { queryClient } = renderModal();
    const walletDialog = await screen.findByRole('dialog', {
      name: 'Record Cash Collection - Test Rider',
    });
    const calendarButton = document.querySelector<HTMLButtonElement>(
      '[data-ds-control="date-trigger"]',
    );

    if (!calendarButton) throw new Error('calendar trigger button was not rendered');
    fireEvent.pointerDown(calendarButton, { pointerType: 'mouse', button: 0 });
    fireEvent.pointerUp(calendarButton, { pointerType: 'mouse', button: 0 });
    fireEvent.click(calendarButton);

    const calendarGrid = await screen.findByRole('grid');

    expect(walletDialog).toBeInTheDocument();
    expect(calendarGrid.closest('[aria-hidden="true"]')).toBeNull();

    queryClient.clear();
  });
});
