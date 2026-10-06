import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import FinancePage from './FinancePage';

const createTransaction = vi.hoisted(() => vi.fn().mockResolvedValue({}));
const deleteTransaction = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock('@app/providers/TemporalContext', () => ({ useTemporalContext: () => ({ selectedMonth: '2026-10' }) }));
vi.mock('@shared/hooks/usePermissions', () => ({ usePermissions: () => ({ permissions: { can_edit: true } }) }));
vi.mock('@modules/finance/hooks/useFinance', () => ({ useFinance: () => ({ loading: false, error: null, revenue: 0, expenses: 0, balance: 0, revenueItems: [{ id: 'tx-1', amount: 125, description: 'تسوية أكتوبر', category: 'إيرادات', type: 'revenue', is_auto: false }], expenseItems: [], createTransaction, deleteTransaction, isSaving: false, isDeleting: false, isSyncing: false, platformStats: null }) }));
vi.mock('../components/TreasuryTab', () => ({ TreasuryTab: () => null }));
vi.mock('../components/TreasurySettingsTab', () => ({ TreasurySettingsTab: () => null }));
vi.mock('../components/TreasuryCategorySummaryTab', () => ({ TreasuryCategorySummaryTab: () => null }));

describe('monthly finance actions', () => {
  beforeEach(() => vi.clearAllMocks());

  it('requires confirmation and leaves the transaction intact when deletion is cancelled', () => {
    render(<FinancePage />);
    fireEvent.click(screen.getByRole('button', { name: 'حذف' }));
    const confirmation = screen.getByRole('dialog', { name: 'حذف الحركة المالية؟' });
    expect(confirmation).toHaveTextContent('تسوية أكتوبر');
    expect(deleteTransaction).not.toHaveBeenCalled();
    fireEvent.click(within(confirmation).getByRole('button', { name: 'إلغاء' }));
    expect(deleteTransaction).not.toHaveBeenCalled();
    expect(screen.getByText('تسوية أكتوبر')).toBeInTheDocument();
  });

  it('deletes the selected transaction only after confirmation', async () => {
    render(<FinancePage />);
    fireEvent.click(screen.getByRole('button', { name: 'حذف' }));
    const confirmation = screen.getByRole('dialog', { name: 'حذف الحركة المالية؟' });
    fireEvent.click(within(confirmation).getByRole('button', { name: 'تأكيد الحذف' }));
    await waitFor(() => expect(deleteTransaction).toHaveBeenCalledWith('tx-1'));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'حذف الحركة المالية؟' })).not.toBeInTheDocument());
  });

  it('keeps the confirmation open when deletion fails so the user can retry', async () => {
    deleteTransaction.mockRejectedValueOnce(new Error('offline'));
    render(<FinancePage />);
    fireEvent.click(screen.getByRole('button', { name: 'حذف' }));
    const confirmation = screen.getByRole('dialog', { name: 'حذف الحركة المالية؟' });
    fireEvent.click(within(confirmation).getByRole('button', { name: 'تأكيد الحذف' }));
    await waitFor(() => expect(deleteTransaction).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('dialog', { name: 'حذف الحركة المالية؟' })).toBeInTheDocument();
  });

  it('distinguishes revenue and expense add controls and submits the correct type', async () => {
    render(<FinancePage />);
    const revenue = screen.getByRole('button', { name: 'إضافة إيراد' });
    const expense = screen.getByRole('button', { name: 'إضافة مصروف' });
    expect(revenue).toBeDisabled();
    expect(expense).toBeDisabled();
    fireEvent.change(screen.getAllByPlaceholderText('0')[0], { target: { value: '125' } });
    fireEvent.click(revenue);
    expect(createTransaction).toHaveBeenCalledWith(expect.objectContaining({ type: 'revenue', amount: 125, month_year: '2026-10' }));
  });
});
