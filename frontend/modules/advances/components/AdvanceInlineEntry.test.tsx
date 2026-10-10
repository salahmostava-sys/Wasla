import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';

import { advanceService } from '@services/advanceService';
import { AdvanceInlineEntry } from './AdvanceInlineEntry';

vi.mock('@services/advanceService', () => ({
  advanceService: {
    create: vi.fn(),
    createInstallments: vi.fn(),
  },
}));

describe('AdvanceInlineEntry', () => {
  it.each([
    ['ar', 'المبلغ (ر.س) *', 'حفظ'],
    ['en', 'Amount (SAR) *', 'Save'],
  ])('creates one installment for the full quick-advance amount in %s', async (lang, amountLabel, saveLabel) => {
    await i18n.changeLanguage(lang);
    vi.mocked(advanceService.create).mockResolvedValue({
      id: 'advance-1',
      employee_id: 'employee-1',
      amount: 1250,
      monthly_amount: 1250,
      total_installments: 1,
      disbursement_date: '2026-08-09',
      first_deduction_month: '2026-08',
      status: 'active',
      note: null,
      attachment_url: null,
      approved_by: null,
      created_at: '2026-08-09T00:00:00Z',
      created_by: null,
      is_written_off: false,
      updated_at: '2026-08-09T00:00:00Z',
      updated_by: null,
      written_off_at: null,
      written_off_reason: null,
    });
    vi.mocked(advanceService.createInstallments).mockResolvedValue(undefined);
    const onSaved = vi.fn();
    render(<AdvanceInlineEntry employeeId="employee-1" onSaved={onSaved} onCancel={vi.fn()} />);

    fireEvent.change(screen.getByLabelText(amountLabel), { target: { value: '1250' } });
    fireEvent.click(screen.getByRole('button', { name: saveLabel }));

    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    expect(advanceService.create).toHaveBeenCalledWith(expect.objectContaining({
      employee_id: 'employee-1',
      amount: 1250,
      monthly_amount: 1250,
      total_installments: 1,
    }));
    expect(advanceService.createInstallments).toHaveBeenCalledWith([
      expect.objectContaining({ advance_id: 'advance-1', amount: 1250, status: 'pending' }),
    ]);
  });
});
