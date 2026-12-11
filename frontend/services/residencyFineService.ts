import { supabase } from '@services/supabase/client';
import { toServiceError } from '@services/serviceError';
import type { TablesInsert } from '@services/supabase/types';
import { fetchAllPages } from '@shared/lib/supabaseUtils';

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

function fineInsert(input: ResidencyFineInput): TablesInsert<'external_deductions'> {
  const note = input.note.trim();
  return {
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
}

function fineKey(employeeId: string, renewalDate: string | null, applyMonth: string, amount: number) {
  return JSON.stringify([RESIDENCY_FINE_DESCRIPTION, employeeId, renewalDate, applyMonth, Math.round(amount * 100)]);
}

async function importedFineId(key: string) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key))).slice(0, 16);
  // UUID version 8 identifies the deterministic, application-defined layout.
  digest[6] = (digest[6] & 0x0f) | 0x80;
  digest[8] = (digest[8] & 0x3f) | 0x80;
  const hex = Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

export const residencyFineService = {
  list: (): Promise<ResidencyFine[]> => fetchAllPages<ResidencyFine>(async (offset, size) => {
    const pageResponse = await supabase
      .from('external_deductions')
      .select('id, employee_id, amount, incident_date, apply_month, payment_status, note, employees:employee_id(name, national_id)')
      .eq('type', 'fine')
      .eq('violation_description', RESIDENCY_FINE_DESCRIPTION)
      .order('apply_month', { ascending: false })
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(offset, offset + size - 1);
    if (pageResponse.error) throw toServiceError(pageResponse.error, 'residencyFineService.list');
    return pageResponse;
  }),

  create: async (input: ResidencyFineInput) => {
    const { error } = await supabase.from('external_deductions').insert(fineInsert(input));
    if (error) throw toServiceError(error, 'residencyFineService.create');
  },

  importMany: async (inputs: ResidencyFineInput[]) => {
    const existing = await residencyFineService.list();
    const seen = new Set(existing.map((fine) =>
      fineKey(fine.employee_id, fine.incident_date, fine.apply_month, Number(fine.amount))));
    const unique = inputs.flatMap((input) => {
      const key = fineKey(input.employeeId, input.renewalDate, input.applyMonth, input.amount);
      if (seen.has(key)) return [];
      seen.add(key);
      return [{ input, key }];
    });
    if (unique.length === 0) return 0;
    const rows = await Promise.all(unique.map(async ({ input, key }) => ({
      ...fineInsert(input),
      id: await importedFineId(key),
    })));
    // One transaction; duplicate retries or simultaneous imports keep the existing row.
    const { data, error } = await supabase.from('external_deductions')
      .upsert(rows, { onConflict: 'id', ignoreDuplicates: true }).select('id');
    if (error) throw toServiceError(error, 'residencyFineService.importMany');
    return data.length;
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
