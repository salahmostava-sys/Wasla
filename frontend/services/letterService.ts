import { supabase } from '@services/supabase/client';
import { toServiceError } from '@services/serviceError';
import { logError } from '@shared/lib/logger';
import { sanitizeLikeQuery } from '@shared/lib/security';
import type {
  LetterApprover,
  LetterEmployeeData,
  LetterheadSnapshot,
  LetterStampStatus,
  LetterStatus,
  LetterTemplateKey,
} from '@services/types/letters';

export interface LetterRow {
  id: string;
  letter_number: string;
  letter_date: string;
  template_key: LetterTemplateKey;
  employee_id: string | null;
  recipient: string | null;
  salutation: string | null;
  subject: string;
  body: string;
  /** Template field values plus `employee` (the LetterEmployeeData snapshot). */
  fields: Record<string, unknown>;
  letterhead: LetterheadSnapshot;
  status: LetterStatus;
  printed_at: string | null;
  source_letter_id: string | null;
  created_at: string;
  created_by: string | null;
  created_by_name?: string | null;
  stamp_status?: LetterStampStatus;
  stamp_requested_to?: string | null;
  stamp_requested_to_name?: string | null;
  stamp_requested_at?: string | null;
  stamp_request_note?: string | null;
  stamp_approved_by?: string | null;
  stamp_approved_by_name?: string | null;
  stamp_approved_at?: string | null;
  stamp_rejection_reason?: string | null;
}

export interface LetterDraftInput {
  template_key: LetterTemplateKey;
  employee_id: string | null;
  letter_date: string;
  recipient: string;
  salutation: string;
  subject: string;
  body: string;
  fields: Record<string, unknown>;
  letterhead: LetterheadSnapshot;
  source_letter_id: string | null;
}

export interface LetterListFilters {
  search?: string;
  templateKey?: LetterTemplateKey;
  status?: LetterStatus;
  stampStatus?: LetterStampStatus;
  from?: string;
  to?: string;
  page: number;
  pageSize: number;
}

export interface LetterEmployeeAutofill {
  employee: LetterEmployeeData;
  plate: string | null;
  latestApprovedLeave: { start: string; end: string } | null;
}

const LETTER_COLUMNS =
  'id, letter_number, letter_date, template_key, employee_id, recipient, salutation, subject, body, fields, letterhead, status, printed_at, source_letter_id, created_at, created_by, created_by_name, stamp_status, stamp_requested_to, stamp_requested_to_name, stamp_requested_at, stamp_request_note, stamp_approved_by, stamp_approved_by_name, stamp_approved_at, stamp_rejection_reason';

const letters = () => supabase.from('letters');

const asRow = (row: unknown): LetterRow => row as LetterRow;

/** Drops null/blank values so missing employee data stays `undefined`. */
function compact<T extends Record<string, string | null | undefined>>(record: T): Partial<Record<keyof T, string>> {
  const out: Partial<Record<keyof T, string>> = {};
  for (const [key, value] of Object.entries(record)) {
    if (typeof value === 'string' && value.trim()) out[key as keyof T] = value.trim();
  }
  return out;
}

/** A LIKE term safe inside a PostgREST `or()` list (no separators or groups). */
function searchTerm(search: string): string {
  return sanitizeLikeQuery(search.trim().replaceAll(/[,()]/g, ' '));
}

function requireAutofillEmployee<T>(employeeResult: { data: T | null; error: unknown }): T {
  if (employeeResult.error || !employeeResult.data) {
    throw toServiceError(employeeResult.error ?? new Error('Employee not found'), 'letterService.getEmployeeAutofill');
  }
  return employeeResult.data;
}

function logAutofillErrors(employeeId: string, assignmentResult: { error: unknown }, leaveResult: { error: unknown }) {
  if (assignmentResult.error) {
    logError('[letterService] autofill vehicle_assignments failed', assignmentResult.error, { meta: { employeeId } });
  }
  if (leaveResult.error) {
    logError('[letterService] autofill leave_requests failed', leaveResult.error, { meta: { employeeId } });
  }
}

export const letterService = {
  async list(filters: LetterListFilters): Promise<{ rows: LetterRow[]; total: number }> {
    const { page, pageSize } = filters;
    let query = letters().select(LETTER_COLUMNS, { count: 'exact' }).order('created_at', { ascending: false });
    if (filters.templateKey) query = query.eq('template_key', filters.templateKey);
    if (filters.status) query = query.eq('status', filters.status);
    if (filters.stampStatus) query = query.eq('stamp_status', filters.stampStatus);
    if (filters.from) query = query.gte('letter_date', filters.from);
    if (filters.to) query = query.lte('letter_date', filters.to);
    if (filters.search?.trim()) {
      const term = searchTerm(filters.search);
      query = query.or(
        [
          `letter_number.ilike.%${term}%`,
          `subject.ilike.%${term}%`,
          `recipient.ilike.%${term}%`,
          `created_by_name.ilike.%${term}%`,
          `fields->employee->>name.ilike.%${term}%`,
          `fields->>payee.ilike.%${term}%`,
        ].join(','),
      );
    }
    const from = (page - 1) * pageSize;
    const { data, error, count } = await query.range(from, from + pageSize - 1);
    if (error) throw toServiceError(error, 'letterService.list');
    return { rows: (data ?? []).map(asRow), total: count ?? 0 };
  },

  async get(id: string): Promise<LetterRow> {
    const { data, error } = await letters().select(LETTER_COLUMNS).eq('id', id).single();
    if (error || !data) throw toServiceError(error ?? new Error('Letter not found'), 'letterService.get');
    return asRow(data);
  },

  async create(input: LetterDraftInput, opts: { printed: boolean }): Promise<LetterRow> {
    const payload = { ...input, printed_at: opts.printed ? new Date().toISOString() : null };
    const { data, error } = await letters().insert(payload as never /* jsonb snapshots are plain objects */).select(LETTER_COLUMNS).single();
    if (error || !data) throw toServiceError(error ?? new Error('Letter insert returned no row'), 'letterService.create');
    return asRow(data);
  },

  async update(id: string, input: Partial<LetterDraftInput>): Promise<LetterRow> {
    const { data, error } = await letters().update(input as never).eq('id', id).select(LETTER_COLUMNS).single();
    if (error || !data) throw toServiceError(error ?? new Error('Letter update returned no row'), 'letterService.update');
    return asRow(data);
  },

  /** Sets printed_at once; a letter already printed is left as it is. */
  async markPrinted(id: string): Promise<LetterRow> {
    const { error } = await letters()
      .update({ printed_at: new Date().toISOString() })
      .eq('id', id)
      .is('printed_at', null);
    if (error) throw toServiceError(error, 'letterService.markPrinted');
    return letterService.get(id);
  },

  async cancel(id: string): Promise<void> {
    const { data, error } = await letters().update({ status: 'cancelled' }).eq('id', id).select('id');
    if (error) throw toServiceError(error, 'letterService.cancel');
    if (!data?.length) throw toServiceError(new Error('letter_not_cancelled'), 'letterService.cancel');
  },

  /** Restores a cancelled letter back to active; zero updated rows throws `letter_not_restored`. */
  async restore(id: string): Promise<void> {
    const { data, error } = await letters()
      .update({ status: 'active' })
      .eq('id', id)
      .eq('status', 'cancelled')
      .select('id');
    if (error) throw toServiceError(error, 'letterService.restore');
    if (!data?.length) throw toServiceError(new Error('letter_not_restored'), 'letterService.restore');
  },

  /**
   * Deletes the letter for good; its number is not reused. RLS turns a delete the
   * caller may not make into zero rows, not an error, so an empty result throws
   * `letter_not_deleted`.
   */
  async remove(id: string): Promise<void> {
    const { data, error } = await letters().delete().eq('id', id).select('id');
    if (error) throw toServiceError(error, 'letterService.remove');
    if (!data?.length) throw toServiceError(new Error('letter_not_deleted'), 'letterService.remove');
  },

  /** Counts for the header tiles; `monthStart` is the first day of the current month (yyyy-MM-dd). */
  async stats(monthStart: string): Promise<{ thisMonth: number; total: number; cancelled: number; pendingStamp: number }> {
    const head = () => letters().select('id', { count: 'exact', head: true });
    const [total, thisMonth, cancelled, pendingStamp] = await Promise.all([
      head(),
      head().gte('letter_date', monthStart),
      head().eq('status', 'cancelled'),
      head().eq('status', 'active').eq('stamp_status', 'pending'),
    ]);
    const error = total.error ?? thisMonth.error ?? cancelled.error ?? pendingStamp.error;
    if (error) throw toServiceError(error, 'letterService.stats');
    return {
      total: total.count ?? 0,
      thisMonth: thisMonth.count ?? 0,
      cancelled: cancelled.count ?? 0,
      pendingStamp: pendingStamp.count ?? 0,
    };
  },

  async listApprovers(): Promise<LetterApprover[]> {
    const { data, error } = await supabase.rpc('list_letter_approvers');
    if (error) throw toServiceError(error, 'letterService.listApprovers');
    return data ?? [];
  },

  async requestStamp(id: string, approverId?: string | null, note?: string | null): Promise<LetterRow> {
    const { data, error } = await supabase.rpc('request_letter_stamp', {
      p_letter_id: id,
      p_approver_id: approverId ?? null,
      p_note: note ?? null,
    });
    if (error || !data) throw toServiceError(error ?? new Error('Letter stamp request failed'), 'letterService.requestStamp');
    return asRow(data);
  },

  async cancelStampRequest(id: string): Promise<LetterRow> {
    const { data, error } = await supabase.rpc('cancel_letter_stamp_request', { p_letter_id: id });
    if (error || !data) throw toServiceError(error ?? new Error('Letter stamp cancel failed'), 'letterService.cancelStampRequest');
    return asRow(data);
  },

  async approveStamp(id: string): Promise<LetterRow> {
    const { data, error } = await supabase.rpc('approve_letter_stamp', { p_letter_id: id });
    if (error || !data) throw toServiceError(error ?? new Error('Letter stamp approval failed'), 'letterService.approveStamp');
    return asRow(data);
  },

  async rejectStamp(id: string, reason: string): Promise<LetterRow> {
    const { data, error } = await supabase.rpc('reject_letter_stamp', { p_letter_id: id, p_reason: reason });
    if (error || !data) throw toServiceError(error ?? new Error('Letter stamp rejection failed'), 'letterService.rejectStamp');
    return asRow(data);
  },

  async getEmployeeAutofill(employeeId: string): Promise<LetterEmployeeAutofill> {
    const [employeeResult, assignmentResult, leaveResult] = await Promise.all([
      supabase
        .from('employees')
        .select('name, name_en, national_id, nationality, job_title, phone, email, join_date')
        .eq('id', employeeId)
        .single(),
      supabase
        .from('vehicle_assignments')
        .select('vehicles(plate_number)')
        .eq('employee_id', employeeId)
        .is('end_date', null)
        .is('returned_at', null)
        .order('start_date', { ascending: false })
        .limit(1),
      supabase
        .from('leave_requests')
        .select('start_date, end_date')
        .eq('employee_id', employeeId)
        .eq('status', 'approved')
        .order('start_date', { ascending: false })
        .limit(1),
    ]);
    const employee = requireAutofillEmployee(employeeResult);
    logAutofillErrors(employeeId, assignmentResult, leaveResult);
    const assignments = (assignmentResult.data ?? []) as unknown as Array<{ vehicles: { plate_number: string | null } | null }>;
    const leaves = (leaveResult.data ?? []) as Array<{ start_date: string; end_date: string }>;
    return {
      employee: {
        name: employee.name,
        ...compact({
          nameEn: employee.name_en,
          idNumber: employee.national_id,
          nationality: employee.nationality,
          jobTitle: employee.job_title,
          phone: employee.phone,
          email: employee.email,
          joinDate: employee.join_date,
        }),
      },
      plate: assignments[0]?.vehicles?.plate_number?.trim() || null,
      latestApprovedLeave: leaves[0] ? { start: leaves[0].start_date, end: leaves[0].end_date } : null,
    };
  },
};
