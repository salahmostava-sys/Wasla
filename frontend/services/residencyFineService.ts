import { supabase } from '@services/supabase/client';
import { toServiceError } from '@services/serviceError';
import type { TablesInsert } from '@services/supabase/types';

/**
 * Residency (iqama) renewal fines.
 *
 * They are ordinary `external_deductions` rows of type `fine`, exactly like traffic
 * violations, so payroll already subtracts them in its «مخالفات» column for their
 * `apply_month` — no separate deduction path. What sets them apart is this fixed
 * `violation_description`, which is also what the advances page filters on. It is
 * written as readable Arabic so the same row reads correctly on the violations page
 * and, through `payroll_note`, on the payslip.
 */
export const RESIDENCY_FINE_DESCRIPTION = 'غرامة تجديد إقامة';

export type ResidencyFine = {
  id: string;
  employee_id: string;
  amount: number;
  incident_date: string | null;
  apply_month: string;
  payment_status: string | null;
  note: string | null;
  employees: { name: string | null; national_id: string | null } | null;
};

export type ResidencyFineInput = {
  employeeId: string;
  amount: number;
  renewalDate: string;
  applyMonth: string;
  note: string;
};

export const residencyFineService = {
  list: async (): Promise<ResidencyFine[]> => {
    const { data, error } = await supabase
      .from('external_deductions')
      .select('id, employee_id, amount, incident_date, apply_month, payment_status, note, employees:employee_id(name, national_id)')
      .eq('type', 'fine')
      .eq('violation_description', RESIDENCY_FINE_DESCRIPTION)
      .order('apply_month', { ascending: false })
      .order('created_at', { ascending: false });
    if (error) throw toServiceError(error, 'residencyFineService.list');
    return data ?? [];
  },

  create: async (input: ResidencyFineInput) => {
    const note = input.note.trim();
    const payload: TablesInsert<'external_deductions'> = {
      employee_id: input.employeeId,
      amount: input.amount,
      type: 'fine',
      apply_month: input.applyMonth,
      incident_date: input.renewalDate,
      violation_description: RESIDENCY_FINE_DESCRIPTION,
      payroll_note: note ? `${RESIDENCY_FINE_DESCRIPTION}: ${note}` : RESIDENCY_FINE_DESCRIPTION,
      note: note || null,
      payment_status: 'unpaid',
      approval_status: 'approved',
    };
    const { error } = await supabase.from('external_deductions').insert(payload);
    if (error) throw toServiceError(error, 'residencyFineService.create');
  },

  remove: async (id: string) => {
    const { error } = await supabase
      .from('external_deductions')
      .delete()
      .eq('id', id)
      .eq('violation_description', RESIDENCY_FINE_DESCRIPTION);
    if (error) throw toServiceError(error, 'residencyFineService.remove');
  },
};
