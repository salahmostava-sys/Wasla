import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Advance } from '../types/advance.types';
import { EditAdvanceModal } from './AdvanceEditDialog';

const advance: Advance = {
  id: 'advance-1', employee_id: 'employee-1', amount: 4250, monthly_amount: 500,
  total_installments: 9, disbursement_date: '2026-08-01', first_deduction_month: '2026-09',
  status: 'active', note: 'سلفة طارئة', created_at: '2026-08-01T00:00:00Z',
  employees: { name: 'أحمد السالم', national_id: '1234567890' }, advance_installments: [],
};

describe('EditAdvanceModal', () => {
  it('hydrates the editable fields from the selected advance and allows cancellation', () => {
    const onClose = vi.fn();
    render(<EditAdvanceModal advance={advance} onClose={onClose} onSaved={vi.fn()} />);

    expect(screen.getByLabelText('المبلغ الإجمالي (ر.س)')).toHaveValue(4250);
    expect(screen.getByLabelText('تاريخ الصرف')).toHaveValue('2026-08-01');
    expect(screen.getByLabelText('ملاحظات')).toHaveValue('سلفة طارئة');
    fireEvent.click(screen.getByRole('button', { name: 'إلغاء' }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
