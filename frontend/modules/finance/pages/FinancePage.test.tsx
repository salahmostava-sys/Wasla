import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import FinancePage from './FinancePage';

const createTransaction = vi.hoisted(() => vi.fn().mockResolvedValue({}));
vi.mock('@app/providers/TemporalContext', () => ({ useTemporalContext: () => ({ selectedMonth: '2026-10' }) }));
vi.mock('@shared/hooks/usePermissions', () => ({ usePermissions: () => ({ permissions: { can_edit: true } }) }));
vi.mock('@modules/finance/hooks/useFinance', () => ({ useFinance: () => ({ loading: false, error: null, revenue: 0, expenses: 0, balance: 0, revenueItems: [], expenseItems: [], createTransaction, isSaving: false, isDeleting: false, isSyncing: false, platformStats: null }) }));
vi.mock('../components/TreasuryTab', () => ({ TreasuryTab: () => null }));
vi.mock('../components/TreasurySettingsTab', () => ({ TreasurySettingsTab: () => null }));
vi.mock('../components/TreasuryCategorySummaryTab', () => ({ TreasuryCategorySummaryTab: () => null }));

describe('monthly finance actions', () => {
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
