import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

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

    fireEvent.click(screen.getByRole('button', { name: 'ملاحظة قديمة' }));
    fireEvent.change(screen.getByPlaceholderText('اكتب ملاحظة...'), { target: { value: 'ملاحظة محدثة' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ' }));

    await waitFor(() => expect(screen.queryByPlaceholderText('اكتب ملاحظة...')).not.toBeInTheDocument());
    expect(onRefresh).toHaveBeenCalledOnce();
  });
});
