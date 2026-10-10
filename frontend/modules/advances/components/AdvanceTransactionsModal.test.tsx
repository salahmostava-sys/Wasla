import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import { advanceService } from '@services/advanceService';
import type { Advance } from '../types/advance.types';
import { TransactionsModal } from './AdvanceTransactionsModal';

vi.mock('@services/advanceService', () => ({ advanceService: { delete: vi.fn() } }));

const advances: Advance[] = [{
  id: 'advance-1', employee_id: 'employee-1', amount: 100, monthly_amount: 100, total_installments: 1,
  disbursement_date: '2026-10-01', first_deduction_month: '2026-10', status: 'active', note: null,
  created_at: '2026-10-01T00:00:00Z', advance_installments: [],
}];

function renderTransactions(canEdit: boolean) {
  return render(<TransactionsModal employeeId="employee-1" employeeName="محمد علي" nationalId="DEMO-1" totalDebt={100} totalPaid={0} remaining={100} advances={advances} allAdvances={advances} canEdit={canEdit} onClose={vi.fn()} onRefresh={vi.fn()} onWriteOff={vi.fn()} onEditAdvance={vi.fn()} />);
}

describe('advance transaction dialog', () => {
  beforeEach(async () => { await i18n.changeLanguage('en'); });

  it('shows a localized read-only history without mutation actions', () => {
    renderTransactions(false);
    expect(screen.getByRole('dialog', { name: 'Transaction history — محمد علي' })).toHaveAttribute('dir', 'ltr');
    expect(screen.getByText('Total debt')).toBeInTheDocument();
    expect(screen.getByText('No transactions for this rider')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Print statement' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Add|Edit|Delete advance|Write off/ })).not.toBeInTheDocument();
  });

  it('requires confirmation in English before deleting the selected advance', () => {
    renderTransactions(true);
    fireEvent.click(screen.getByRole('button', { name: 'Delete advance' }));
    const warning = screen.getByRole('alertdialog', { name: 'Confirm advance deletion' });
    expect(warning).toHaveTextContent('This advance and all its installments will be permanently deleted. This action cannot be undone.');
    expect(advanceService.delete).not.toHaveBeenCalled();
    fireEvent.click(within(warning).getByRole('button', { name: 'Cancel' }));
    expect(advanceService.delete).not.toHaveBeenCalled();
  });
});
