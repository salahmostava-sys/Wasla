import { supabase } from '@services/supabase/client';
import { handleSupabaseError } from '@services/serviceError';
import { filterOperationallyVisibleEmployees } from '@shared/lib/employeeVisibility';
import { fetchAllPages } from '@shared/lib/supabaseUtils';
import type { Json, TablesInsert } from '@services/supabase/types';

export type AdvanceEditFields = Pick<AdvancePayload, 'amount' | 'monthly_amount' | 'disbursement_date' | 'first_deduction_month'> & {
  status: string;
  note: string | null;
  attachment_url: string | null;
};
export type AdvanceEditSnapshot = AdvanceEditFields & { total_installments: number };

export interface AdvancePayload {
  employee_id: string;
  amount: number;
  monthly_amount: number;
  total_installments: number;
  disbursement_date: string;
  first_deduction_month: string;
  note?: string | null;
  status?: string;
  attachment_url?: string | null;
}

export interface InstallmentUpdate {
  status?: string;
  paid_date?: string | null;
  notes?: string | null;
}

export const advanceService = {
  createWithInstallments: async (requestId: string, payload: AdvancePayload) => {
    const { data, error } = await supabase.rpc('create_advance_with_installments', {
      p_request_id: requestId, p_payload: payload as unknown as Json,
    });
    if (error) handleSupabaseError(error, 'advanceService.createWithInstallments');
    if (data !== 0 && data !== 1) throw new Error('Invalid advance creation response');
  },
  editWithInstallments: async (id: string, payload: AdvanceEditFields, expected: AdvanceEditSnapshot) => {
    const { error } = await supabase.rpc('edit_advance_with_installments', {
      p_advance_id: id, p_payload: payload as Json, p_expected: expected as Json,
    });
    if (error) handleSupabaseError(error, 'advanceService.editWithInstallments');
  },

  importWithInstallments: async (fingerprint: string, rows: AdvancePayload[]) => {
    const { data, error } = await supabase.rpc('import_advances_with_installments', {
      p_fingerprint: fingerprint, p_rows: rows as unknown as Json,
    });
    if (error) handleSupabaseError(error, 'advanceService.importWithInstallments');
    if (data !== 0 && data !== rows.length) throw new Error('Invalid advance import response');
    return data;
  },
  getAll: async () => {
    try {
      // Paged so the list is no longer cut at PostgREST's 1000-row cap; `id`
      // breaks created_at ties so offset paging is deterministic. Columns are
      // exactly the Advance / Installment fields the advances page reads.
      return await fetchAllPages(async (offset, limit) => await supabase
        .from('advances')
        .select(
          'id, employee_id, amount, monthly_amount, total_installments, disbursement_date, first_deduction_month, status, note, created_at, is_written_off, written_off_reason, attachment_url, employees(name, national_id), advance_installments(id, advance_id, month_year, amount, status, deducted_at, notes)',
        )
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(offset, offset + limit - 1));
    } catch (error) {
      handleSupabaseError(error, 'advanceService.getAll');
    }
  },

  getById: async (id: string) => {
    const { data, error } = await supabase
      .from('advances')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) handleSupabaseError(error, 'advanceService.getById');
    return data;
  },

  create: async (payload: AdvancePayload) => {
    const { data, error } = await supabase
      .from('advances')
      .insert(payload as unknown as TablesInsert<'advances'>)
      .select()
      .single();
    if (error) handleSupabaseError(error, 'advanceService.create');
    return data;
  },

  insertMany: async (rows: AdvancePayload[]) => {
    const { error } = await supabase
      .from('advances')
      .insert(rows as unknown as TablesInsert<'advances'>[]);
    if (error) handleSupabaseError(error, 'advanceService.insertMany');
  },

  update: async (id: string, payload: Partial<AdvancePayload>) => {
    const { error } = await supabase
      .from('advances')
      .update(payload as never)
      .eq('id', id);
    if (error) handleSupabaseError(error, 'advanceService.update');
  },

  updateStatus: async (id: string, status: string) => {
    const { error } = await supabase
      .from('advances')
      .update({ status } as never)
      .eq('id', id);
    if (error) handleSupabaseError(error, 'advanceService.updateStatus');
  },

  delete: async (id: string) => {
    // advance_installments.advance_id has ON DELETE CASCADE in the DB schema,
    // so deleting the parent advance automatically removes all child installments
    // atomically — no need for a separate manual delete step.
    const { error } = await supabase.from('advances').delete().eq('id', id);
    if (error) handleSupabaseError(error, 'advanceService.delete');
  },

  deleteMany: async (ids: string[]) => {
    // Same as delete: ON DELETE CASCADE handles installments atomically.
    const { error } = await supabase.from('advances').delete().in('id', ids);
    if (error) handleSupabaseError(error, 'advanceService.deleteMany');
  },

  writeOffMany: async (ids: string[], reason: string) => {
    const { error } = await supabase
      .from('advances')
      .update({
        is_written_off: true,
        written_off_at: new Date().toISOString(),
        written_off_reason: reason,
      } as never)
      .in('id', ids);
    if (error) handleSupabaseError(error, 'advanceService.writeOffMany');
  },

  restoreWrittenOffMany: async (ids: string[]) => {
    const { error } = await supabase
      .from('advances')
      .update({
        is_written_off: false,
        written_off_at: null,
        written_off_reason: null,
      } as never)
      .in('id', ids);
    if (error) handleSupabaseError(error, 'advanceService.restoreWrittenOffMany');
  },

  getInstallments: async (advanceId: string) => {
    const { data, error } = await supabase
      .from('advance_installments')
      .select('id, advance_id, month_year, amount, status, paid_date, notes, deducted_at')
      .eq('advance_id', advanceId)
      .order('month_year');
    if (error) handleSupabaseError(error, 'advanceService.getInstallments');
    return data ?? [];
  },

  createInstallments: async (installments: Record<string, unknown>[]) => {
    const { error } = await supabase.from('advance_installments').insert(installments as unknown as TablesInsert<'advance_installments'>[]);
    if (error) handleSupabaseError(error, 'advanceService.createInstallments');
  },

  updateInstallment: async (id: string, payload: InstallmentUpdate) => {
    const { error } = await supabase
      .from('advance_installments')
      .update(payload as never)
      .eq('id', id);
    if (error) handleSupabaseError(error, 'advanceService.updateInstallment');
  },

  updateInstallmentNote: async (id: string, notes: string | null) => {
    const { error } = await supabase
      .from('advance_installments')
      .update({ notes })
      .eq('id', id);
    if (error) handleSupabaseError(error, 'advanceService.updateInstallmentNote');
  },

  deleteInstallment: async (id: string) => {
    const { error } = await supabase.from('advance_installments').delete().eq('id', id);
    if (error) handleSupabaseError(error, 'advanceService.deleteInstallment');
  },

  deletePendingInstallments: async (advanceId: string) => {
    const { error } = await supabase
      .from('advance_installments')
      .delete()
      .eq('advance_id', advanceId)
      .eq('status', 'pending');
    if (error) handleSupabaseError(error, 'advanceService.deletePendingInstallments');
  },

  getInstallmentsByIds: async (installmentIds: string[]) => {
    if (!installmentIds.length) return [];
    const CHUNK_SIZE = 100;
    const chunks = Array.from({ length: Math.ceil(installmentIds.length / CHUNK_SIZE) }, (_, i) =>
      installmentIds.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE),
    );
    const pages = await Promise.all(chunks.map(async (chunk) => {
      const { data, error } = await supabase
        .from('advance_installments')
        .select('id, advance_id, status')
        .in('id', chunk);
      if (error) handleSupabaseError(error, 'advanceService.getInstallmentsByIds');
      return data ?? [];
    }));
    return pages.flat();
  },

  getAdvanceInstallmentStatuses: async (advanceId: string) => {
    const { data, error } = await supabase
      .from('advance_installments')
      .select('status')
      .eq('advance_id', advanceId);
    if (error) handleSupabaseError(error, 'advanceService.getAdvanceInstallmentStatuses');
    return data ?? [];
  },

  getMonthInstallmentsForAdvances: async (selectedMonth: string, advanceIds: string[]) => {
    if (!advanceIds.length) return [];
    const CHUNK_SIZE = 100;
    const chunks = Array.from({ length: Math.ceil(advanceIds.length / CHUNK_SIZE) }, (_, i) =>
      advanceIds.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE),
    );
    try {
      const pages = await Promise.all(chunks.map((chunk) =>
        fetchAllPages(async (offset, limit) => await supabase
          .from('advance_installments')
          .select('id, advance_id, amount, status')
          .eq('month_year', selectedMonth)
          .in('advance_id', chunk)
          .order('id')
          .range(offset, offset + limit - 1)),
      ));
      return pages.flat();
    } catch (error) {
      handleSupabaseError(error, 'advanceService.getMonthInstallmentsForAdvances');
      return [];
    }
  },

  getPendingInstallmentsForAdvances: async (advanceIds: string[]) => {
    if (!advanceIds.length) return [];
    // Chunk <= 100 IDs in parallel AND paginate each chunk past PostgREST's 1,000-row cap
    // so payroll remaining-advance balances are never silently truncated.
    const CHUNK_SIZE = 100;
    type InstallmentRow = { advance_id: string; amount: number; status: string };
    const chunks = Array.from({ length: Math.ceil(advanceIds.length / CHUNK_SIZE) }, (_, i) =>
      advanceIds.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE),
    );
    try {
      const pages = await Promise.all(chunks.map((chunk) =>
        fetchAllPages<InstallmentRow>(async (offset, limit) => await supabase
          .from('advance_installments')
          .select('advance_id, amount, status')
          .in('status', ['pending', 'deferred'])
          .in('advance_id', chunk)
          .order('id')
          .range(offset, offset + limit - 1)),
      ));
      return pages.flat();
    } catch (error) {
      handleSupabaseError(error, 'advanceService.getPendingInstallmentsForAdvances');
      return [];
    }
  },

  getActiveByEmployee: async (employeeId: string) => {
    const { data, error } = await supabase
      .from('advances')
      .select('id, amount, status')
      .eq('employee_id', employeeId)
      .eq('status', 'active');
    if (error) handleSupabaseError(error, 'advanceService.getActiveByEmployee');
    return data ?? [];
  },

  getActiveAndPausedForSalaryContext: async () => {
    try {
      return await fetchAllPages(async (offset, limit) => await supabase
        .from('advances')
        .select('id, employee_id, status, amount, monthly_amount')
        .in('status', ['active', 'paused'])
        .order('id')
        .range(offset, offset + limit - 1));
    } catch (error) {
      handleSupabaseError(error, 'advanceService.getActiveAndPausedForSalaryContext');
      return [];
    }
  },

  getEmployees: async () => {
    try {
      const data = await fetchAllPages(async (offset, limit) => await supabase
        .from('employees')
        .select('id, name, national_id, sponsorship_status, probation_end_date')
        .eq('status', 'active')
        .order('name')
        .order('id')
        .range(offset, offset + limit - 1));
      return filterOperationallyVisibleEmployees(data);
    } catch (error) {
      handleSupabaseError(error, 'advanceService.getEmployees');
      return [];
    }
  },

  /**
   * Violation imports are historical evidence, so matching must include former
   * employees. Do not reuse the operational employee list here.
   */
  getEmployeesForViolationImport: async () => {
    try {
      return await fetchAllPages(async (offset, limit) => await supabase
        .from('employees')
        .select('id, name, national_id, sponsorship_status, probation_end_date, status')
        .order('name')
        .order('id')
        .range(offset, offset + limit - 1));
    } catch (error) {
      handleSupabaseError(error, 'advanceService.getEmployeesForViolationImport');
      return [];
    }
  },
};
