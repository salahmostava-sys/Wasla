import { supabase } from '@services/supabase/client';
import { handleSupabaseError } from '@services/serviceError';

const PAGE_SIZE = 1000;

export const externalDeductionService = {
  getApprovedByMonth: async (monthYear: string) => {
    // Paginate: PostgREST caps an unbounded select() at 1000 rows, and a month
    // with more approved deductions than that was silently missing the rest —
    // those employees were never having the deduction subtracted from net pay.
    const allRows: { employee_id: string; amount: number; type: string; payroll_note: string | null; payment_status: string | null }[] = [];
    let offset = 0;
    let hasMore = true;
    while (hasMore) {
      const { data, error } = await supabase
        .from('external_deductions')
        .select('employee_id, amount, type, payroll_note, payment_status')
        .eq('apply_month', monthYear)
        .eq('approval_status', 'approved')
        // `id` is a unique tiebreaker so paging is deterministic even when many
        // rows share every other sortable column.
        .order('id')
        .range(offset, offset + PAGE_SIZE - 1);
      if (error) handleSupabaseError(error, 'externalDeductionService.getApprovedByMonth');
      const rows = data ?? [];
      allRows.push(...rows.filter((row) => row.type !== 'fine' || row.payment_status !== 'paid'));
      hasMore = rows.length === PAGE_SIZE;
      offset += PAGE_SIZE;
    }
    return allRows;
  },
};


