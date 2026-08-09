import { describe, expect, it } from 'vitest';

import type { Advance } from '../types/advance.types';
import { advanceTransactionRows } from './advanceTransactions';

const advances: Advance[] = [
  {
    id: 'later-advance', employee_id: 'employee-1', amount: 2000, monthly_amount: 500,
    total_installments: 1, disbursement_date: '2026-08-01', first_deduction_month: '2026-10',
    status: 'active', note: null, created_at: '2026-08-01T00:00:00Z', attachment_url: 'receipt.pdf',
    advance_installments: [{
      id: 'october', advance_id: 'later-advance', month_year: '2026-10', amount: 500,
      status: 'pending', deducted_at: null, notes: null,
    }],
  },
  {
    id: 'earlier-advance', employee_id: 'employee-1', amount: 1000, monthly_amount: 250,
    total_installments: 1, disbursement_date: '2026-07-01', first_deduction_month: '2026-09',
    status: 'active', note: null, created_at: '2026-07-01T00:00:00Z',
    advance_installments: [{
      id: 'september', advance_id: 'earlier-advance', month_year: '2026-09', amount: 250,
      status: 'deducted', deducted_at: '2026-09-28', notes: 'تم الخصم',
    }],
  },
];

describe('advanceTransactionRows', () => {
  it('sorts installments chronologically and preserves their source advance context', () => {
    const rows = advanceTransactionRows(advances);

    expect(rows.map((row) => row.id)).toEqual(['september', 'october']);
    expect(rows[0]).toMatchObject({ advanceDate: '2026-07-01', advanceTotal: 1000 });
    expect(rows[1]).toMatchObject({ advanceDate: '2026-08-01', advanceTotal: 2000, attachmentUrl: 'receipt.pdf' });
  });
});
