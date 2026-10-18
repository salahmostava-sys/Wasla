import { render, screen, fireEvent } from '@testing-library/react';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import { TreasuryLedgerTable } from './TreasuryLedgerTable';
import { TreasuryEditTransactionRow } from './TreasuryEditTransactionRow';
import { createEmptyTransactionForm } from './TreasuryAddTransactionForm';
import { EMPTY_TREASURY_LEDGER_FILTERS, TreasuryLedgerFilters } from './TreasuryLedgerFilters';
import type { TreasuryTransaction } from '../types/treasury';

const tx = (overrides: Partial<TreasuryTransaction> = {}): TreasuryTransaction => ({
  id: 'tx-1',
  transaction_date: '2026-03-04',
  description: 'Fuel top-up',
  amount: 1500,
  type: 'expense',
  account_id: 'acc-1',
  account: { id: 'acc-1', name: 'Main' },
  category_id: 'cat-1',
  category: { id: 'cat-1', name: 'Fuel' },
  ...overrides,
} as TreasuryTransaction);

const noop = vi.fn();

function renderTable(transactions: TreasuryTransaction[], overrides: Record<string, unknown> = {}) {
  return render(
    <TreasuryLedgerTable
      transactions={transactions}
      editingTransactionId={null}
      editRow={null}
      onEdit={noop}
      onDelete={noop}
      onViewAttachment={noop}
      onDownloadAttachment={noop}
      {...overrides}
    />,
  );
}

describe('TreasuryLedgerTable', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage('ar');
  });

  afterAll(async () => {
    await i18n.changeLanguage('ar');
  });

  it('scopes every column header and uses the description as the row header', () => {
    renderTable([tx()]);

    for (const key of ['sequence', 'date', 'treasuryColDescription', 'treasuryColType', 'actions'] as const) {
      expect(screen.getByRole('columnheader', { name: i18n.t(key) })).toHaveAttribute('scope', 'col');
    }
    expect(screen.getByRole('rowheader', { name: 'Fuel top-up' })).toHaveAttribute('scope', 'row');
  });

  it('names the row actions instead of relying on a tooltip alone', () => {
    renderTable([tx()]);

    expect(screen.getByRole('button', { name: i18n.t('treasuryEditEntry') })).toBeInTheDocument();
    // The delete label states what will be removed, not just "delete".
    expect(screen.getByRole('button', {
      name: i18n.t('treasuryDeleteEntry', { type: i18n.t('treasuryTypeExpense'), amount: '1,500' }),
    })).toBeInTheDocument();
  });

  it('names the attachment actions when an attachment exists', () => {
    renderTable([tx({ attachment_url: 'https://example.test/a.pdf' })]);

    expect(screen.getByRole('button', { name: i18n.t('treasuryViewAttachment') })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: i18n.t('treasuryDownloadAttachment') })).toBeInTheDocument();
  });

  it('shows a described empty state rather than a bare cell', () => {
    renderTable([]);

    expect(screen.getByText(i18n.t('treasuryNoTransactions'))).toBeInTheDocument();
    expect(screen.getByText(i18n.t('treasuryNoTransactionsHint'))).toBeInTheDocument();
  });

  it('renders transaction types in English when the language switches', async () => {
    await i18n.changeLanguage('en');
    renderTable([tx({ type: 'income' }), tx({ id: 'tx-2', type: 'transfer' })]);

    expect(screen.getByText('Income')).toBeInTheDocument();
    expect(screen.getByText('Transfer')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Description' })).toBeInTheDocument();
  });
});

describe('TreasuryEditTransactionRow', () => {
  afterAll(async () => {
    await i18n.changeLanguage('ar');
  });

  it('names save and cancel icon buttons in the current language with mobile-sized targets', async () => {
    await i18n.changeLanguage('en');
    render(<table><tbody><TreasuryEditTransactionRow
      form={createEmptyTransactionForm()} accounts={[]} categories={[]} apps={[]}
      isSubmitting={false} onFormChange={noop} onCancel={noop} onSubmit={noop}
    /></tbody></table>);

    for (const key of ['save', 'cancel'] as const) {
      const button = screen.getByRole('button', { name: i18n.t(key) });
      expect(button).toHaveAttribute('title', i18n.t(key));
      expect(button).toHaveClass('h-11', 'w-11');
    }
  });
});

describe('TreasuryLedgerFilters', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('ar');
  });

  afterAll(async () => {
    await i18n.changeLanguage('ar');
  });

  const renderFilters = (overrides: Record<string, unknown> = {}) => render(
    <TreasuryLedgerFilters
      filters={EMPTY_TREASURY_LEDGER_FILTERS}
      accounts={[{ id: 'acc-1', name: 'Main' }] as never}
      categories={[{ id: 'cat-1', name: 'Fuel' }] as never}
      transactions={[tx({ type: 'income', amount: 200 }), tx({ id: 'tx-2', type: 'expense', amount: 50 })]}
      onChange={noop}
      onClear={noop}
      {...overrides}
    />,
  );

  it('labels every filter control', () => {
    renderFilters();

    expect(screen.getByLabelText(i18n.t('treasuryFilterTransactionType'))).toBeInTheDocument();
    expect(screen.getByLabelText(i18n.t('treasuryColAccount'))).toBeInTheDocument();
    expect(screen.getByLabelText(i18n.t('treasuryColCategory'))).toBeInTheDocument();
    expect(screen.getByLabelText(i18n.t('treasuryColDescription'))).toBeInTheDocument();
  });

  it('reports running totals in a live region', () => {
    renderFilters();

    const totals = screen.getByRole('status');
    expect(totals).toHaveTextContent(i18n.t('treasuryTotalsIncomeInline', { amount: '200' }));
    expect(totals).toHaveTextContent(i18n.t('treasuryTotalsExpensesInline', { amount: '50' }));
  });

  it('only offers the clear action once a filter is set', () => {
    const { unmount } = renderFilters();
    expect(screen.queryByRole('button', { name: i18n.t('treasuryClearFilters') })).not.toBeInTheDocument();
    unmount();

    const onClear = vi.fn();
    renderFilters({ filters: { ...EMPTY_TREASURY_LEDGER_FILTERS, type: 'income' }, onClear });
    fireEvent.click(screen.getByRole('button', { name: i18n.t('treasuryClearFilters') }));
    expect(onClear).toHaveBeenCalledTimes(1);
  });
});
