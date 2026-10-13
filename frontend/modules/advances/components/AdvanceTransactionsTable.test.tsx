import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';

import { advanceService } from '@services/advanceService';
import type { AdvanceTransactionRow } from '@modules/advances/lib/advanceTransactions';
import { AdvanceTransactionsTable } from './AdvanceTransactionsTable';

vi.mock('@services/advanceService', () => ({
  advanceService: { updateInstallmentNote: vi.fn() },
}));

const row: AdvanceTransactionRow = {
  id: 'installment-1', advance_id: 'advance-1', month_year: '2026-09', amount: 500,
  status: 'deducted', deducted_at: '2026-09-28', notes: 'ملاحظة قديمة',
  advanceDate: '2026-08-01', advanceTotal: 4250, attachmentUrl: null,
};

describe('AdvanceTransactionsTable', () => {
  beforeEach(async () => { await i18n.changeLanguage('ar'); });

  it('keeps notes readable without exposing edit or delete actions to a read-only user', () => {
    render(<AdvanceTransactionsTable rows={[row]} totalDebt={4250} totalPaid={500} canEdit={false} onRefresh={vi.fn()} onRequestDelete={vi.fn()} />);
    expect(screen.getByText('ملاحظة قديمة')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /ملاحظة|حذف/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('localizes English transaction actions and selects the requested installment', async () => {
    await i18n.changeLanguage('en');
    const onRequestDelete = vi.fn();
    render(<AdvanceTransactionsTable rows={[row, { ...row, id: 'installment-2', month_year: '2026-10', status: 'pending', notes: null }]} totalDebt={4250} totalPaid={500} canEdit onRefresh={vi.fn()} onRequestDelete={onRequestDelete} />);
    expect(screen.getByRole('region', { name: 'Advance transactions' })).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('columnheader', { name: 'Amount received' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Edit note for transaction 1 (2026-09)' }));
    expect(screen.getByRole('textbox', { name: 'Note for transaction 1 (2026-09)' })).toHaveValue('ملاحظة قديمة');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete transaction 2 (2026-10)' }));
    expect(onRequestDelete).toHaveBeenCalledWith('installment-2');
  });
  it('returns to read mode and refreshes the table after saving a note', async () => {
    vi.mocked(advanceService.updateInstallmentNote).mockResolvedValue(undefined);
    const onRefresh = vi.fn();
    render(
      <AdvanceTransactionsTable
        rows={[row]}
        totalDebt={4250}
        totalPaid={500}
        canEdit
        onRefresh={onRefresh}
        onRequestDelete={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'تعديل ملاحظة العملية 1 (2026-09)' }));
    fireEvent.change(screen.getByPlaceholderText('اكتب ملاحظة...'), { target: { value: 'ملاحظة محدثة' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ' }));

    await waitFor(() => expect(screen.queryByPlaceholderText('اكتب ملاحظة...')).not.toBeInTheDocument());
    expect(onRefresh).toHaveBeenCalledOnce();
  });
});
