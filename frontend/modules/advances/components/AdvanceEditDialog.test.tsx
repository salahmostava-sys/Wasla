import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import type { Advance } from '../types/advance.types';
import { EditAdvanceModal } from './AdvanceEditDialog';

const advance: Advance = {
  id: 'advance-1', employee_id: 'employee-1', amount: 4250, monthly_amount: 500,
  total_installments: 9, disbursement_date: '2026-08-01', first_deduction_month: '2026-09',
  status: 'active', note: 'سلفة طارئة', created_at: '2026-08-01T00:00:00Z',
  employees: { name: 'أحمد السالم', national_id: '1234567890' }, advance_installments: [],
};

describe('EditAdvanceModal', () => {
  it.each([
    ['ar', 'المبلغ الإجمالي (ر.س)', 'تاريخ الصرف', 'ملاحظات', 'إلغاء', 'rtl'],
    ['en', 'Total amount (SAR)', 'Disbursement date', 'Notes', 'Cancel', 'ltr'],
  ])('hydrates the editable fields and allows cancellation in %s', async (lang, amountLabel, dateLabel, noteLabel, cancelLabel, dir) => {
    await i18n.changeLanguage(lang);
    const onClose = vi.fn();
    render(<EditAdvanceModal advance={advance} onClose={onClose} onSaved={vi.fn()} />);

    expect(screen.getByLabelText(amountLabel)).toHaveValue(4250);
    expect(screen.getByLabelText(dateLabel)).toHaveValue('2026-08-01');
    expect(screen.getByLabelText(noteLabel)).toHaveValue('سلفة طارئة');
    expect(screen.getByRole('dialog')).toHaveAttribute('dir', dir);
    fireEvent.click(screen.getByRole('button', { name: cancelLabel }));
    expect(onClose).toHaveBeenCalledOnce();
  });
  it('keeps edited values until the user explicitly discards them', async () => {
    await i18n.changeLanguage('en');
    const onClose = vi.fn();
    render(<EditAdvanceModal advance={advance} onClose={onClose} onSaved={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Total amount (SAR)'), { target: { value: '4300' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'You have unsaved changes' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Continue editing' }));
    expect(screen.getByLabelText('Total amount (SAR)')).toHaveValue(4300);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

});
