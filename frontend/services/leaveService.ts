import { supabase } from '@services/supabase/client';
import { handleSupabaseError } from '@services/serviceError';
import { isOperationallyVisibleEmployee } from '@shared/lib/employeeVisibility';
import type {
  FlightTicketRequestStatus,
  LeaveBalance,
  LeaveLedgerEntry,
  LeavePolicyRow,
  LeaveRequestInput,
  LeaveRequestRow,
  LeaveTravelDetailsInput,
  LeaveTypeRow,
  OpeningBalanceInput,
  PublicHolidayRow,
} from '@services/types/leave';
import type { AbsenceRequest } from '@shared/lib/leaveAbsence';
import { addDays, format, parseISO } from 'date-fns';
import { todayISO } from '@shared/lib/formatters';
import { fetchAllPages } from '@shared/lib/supabaseUtils';

/**
 * جداول الإجازات ليست بعد في الأنواع المولَّدة لـ Supabase (تحتاج تطبيق ترحيلة
 * 20260810120000 ثم `npm run gen:types`)، فيُستخدم نفس المخرج المتبع في
 * `performanceService.ts` للجداول غير المطبوعة. الأنواع تُفرض عند حدود الإرجاع
 * أدناه، فالمستهلك يتعامل مع بيانات مطبوعة بالكامل.
 */
type GenericTableClient = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any; // skipcq: JS-0323
};

const sb = supabase as unknown as GenericTableClient & typeof supabase;

/** نفس سبب `GenericTableClient`: دوال الإجازات ليست بعد في الأنواع المولَّدة. */
type DynamicRpc = (
  name: string,
  params: Record<string, unknown>,
) => Promise<{ data: unknown; error: unknown }>;

const rpc = supabase.rpc.bind(supabase) as unknown as DynamicRpc;

const ABSENCE_WINDOW_DAYS = 30;

const shiftDays = (isoDate: string, days: number): string =>
  format(addDays(parseISO(isoDate), days), 'yyyy-MM-dd');

/** التأشيرة لا معنى لها بلا سفر — قيد leave_requests_visa_requires_travel يرفضها أصلاً. */
const travelColumns = (input: LeaveTravelDetailsInput): LeaveTravelDetailsInput => ({
  is_travel: input.is_travel,
  exit_reentry_visa_no: input.is_travel ? (input.exit_reentry_visa_no?.trim() || null) : null,
  exit_reentry_visa_expiry: input.is_travel ? (input.exit_reentry_visa_expiry || null) : null,
});

/** Reads every page (past PostgREST's 1000-row cap) and reports failures under `context`. */
async function fetchAllPagesOrThrow(
  context: string,
  fetchPage: (offset: number, limit: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>,
): Promise<unknown[]> {
  try {
    return await fetchAllPages<unknown>(async (offset, limit) => await fetchPage(offset, limit));
  } catch (error) {
    handleSupabaseError(error, context);
  }
}

/**
 * PostgREST يُرجع أعمدة numeric كأرقام JSON، لكن سلسلة نصية تمر دون خطأ نوعي
 * وتتحول جمعاً إلى ربط نصي ("1.75" + 2 = "1.752") فيفسد الرصيد بصمت.
 * التحويل الصريح هنا يقطع هذا الاحتمال عند الحدود.
 */
function num(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function mapBalance(row: Record<string, unknown>): LeaveBalance {
  return {
    employee_id: String(row.employee_id),
    employee_name: String(row.employee_name ?? ''),
    opening_days: num(row.opening_days),
    accrued_days: num(row.accrued_days),
    carryover_days: num(row.carryover_days),
    adjustment_days: num(row.adjustment_days),
    used_days: num(row.used_days),
    encashed_days: num(row.encashed_days),
    settled_days: num(row.settled_days),
    pending_days: num(row.pending_days),
    available_days: num(row.available_days),
  };
}

function mapLedgerEntry(row: Record<string, unknown>): LeaveLedgerEntry {
  return {
    id: String(row.id),
    employee_id: String(row.employee_id),
    entry_date: String(row.entry_date),
    days: num(row.days),
    source: row.source as LeaveLedgerEntry['source'],
    ref_id: (row.ref_id as string | null) ?? null,
    note: (row.note as string | null) ?? null,
    created_by: (row.created_by as string | null) ?? null,
    created_at: String(row.created_at),
  };
}

type EmpMeta = {
  join_date: string | null;
  status: string | null;
  sponsorship_status: string | null;
  probation_end_date: string | null;
  job_title: string | null;
};

function buildEmployeeMetaMap(rows: unknown[] | null): Map<string, EmpMeta> {
  const empMap = new Map<string, EmpMeta>();
  if (!rows) return empMap;

  for (const e of rows as Array<{
    id: string;
    join_date: string | null;
    status?: string | null;
    sponsorship_status?: string | null;
    probation_end_date?: string | null;
    job_title?: string | null;
  }>) {
    empMap.set(e.id, {
      join_date: e.join_date ?? null,
      status: e.status ?? null,
      sponsorship_status: e.sponsorship_status ?? null,
      probation_end_date: e.probation_end_date ?? null,
      job_title: e.job_title ?? null,
    });
  }
  return empMap;
}

type LeaveHistoryMaps = {
  lastLeaveMap: Map<string, string>;
  lastTicketMap: Map<string, string>;
};

function hasLegacyTicketMarker(reason: string | null): boolean {
  return Boolean(reason && (
    reason.includes('تذكرة طيران') ||
    reason.includes('تذكرة سفر') ||
    reason.includes('[FLIGHT_TICKET')
  ));
}

function inferLegacyTicketStatus(leaveStatus: unknown): FlightTicketRequestStatus {
  if (leaveStatus === 'approved') return 'issued';
  if (leaveStatus === 'rejected') return 'rejected';
  if (leaveStatus === 'cancelled') return 'cancelled';
  return 'requested';
}

function extractLeaveAndTicketMaps(rows: unknown[] | null): LeaveHistoryMaps {
  const lastLeaveMap = new Map<string, string>();
  const lastTicketMap = new Map<string, string>();
  if (!rows) return { lastLeaveMap, lastTicketMap };

  for (const req of rows as Array<{
    employee_id: string;
    end_date: string;
    status: string;
    flight_ticket_status?: string;
    flight_ticket_issued_at?: string | null;
    reason: string | null;
  }>) {
    const lastLeave = lastLeaveMap.get(req.employee_id);
    if (req.status === 'approved' && (!lastLeave || req.end_date > lastLeave)) {
      lastLeaveMap.set(req.employee_id, req.end_date);
    }

    const isExplicitIssued = req.flight_ticket_status === 'issued';
    const isLegacyIssued = req.status === 'approved' &&
      (!req.flight_ticket_status || req.flight_ticket_status === 'none') &&
      hasLegacyTicketMarker(req.reason);

    if (isExplicitIssued || isLegacyIssued) {
      const ticketDate = req.flight_ticket_issued_at ? req.flight_ticket_issued_at.slice(0, 10) : req.end_date;
      const lastTicket = lastTicketMap.get(req.employee_id);
      if (!lastTicket || ticketDate > lastTicket) {
        lastTicketMap.set(req.employee_id, ticketDate);
      }
    }
  }

  return { lastLeaveMap, lastTicketMap };
}

export const leaveService = {
  getBalances: async (): Promise<LeaveBalance[]> => {
    // Each read is paged past PostgREST's 1000-row cap with a unique final
    // order so offset paging is deterministic.
    const [balanceRows, employeeRows, requestRows] = await Promise.all([
      fetchAllPagesOrThrow('leaveService.getBalances.balances', (offset, limit) => sb.from('leave_balances')
        .select('employee_id, employee_name, opening_days, accrued_days, carryover_days, adjustment_days, used_days, encashed_days, settled_days, pending_days, available_days')
        .order('employee_name')
        // One view row per employee, so employee_id is unique.
        .order('employee_id')
        .range(offset, offset + limit - 1)),
      fetchAllPagesOrThrow('leaveService.getBalances.employees', (offset, limit) => sb.from('employees')
        .select('id, join_date, status, sponsorship_status, probation_end_date, job_title')
        .order('id')
        .range(offset, offset + limit - 1)),
      fetchAllPagesOrThrow('leaveService.getBalances.requests', (offset, limit) => sb.from('leave_requests')
        .select('employee_id, end_date, status, includes_flight_ticket, flight_ticket_status, flight_ticket_issued_at, reason')
        .or('status.eq.approved,flight_ticket_status.eq.issued')
        .order('end_date', { ascending: false })
        .order('id', { ascending: false })
        .range(offset, offset + limit - 1)),
    ]);

    const empMap = buildEmployeeMetaMap(employeeRows);
    const { lastLeaveMap, lastTicketMap } = extractLeaveAndTicketMaps(requestRows);

    const balances = (balanceRows as Record<string, unknown>[]).map((row) => {
      const balance = mapBalance(row);
      const emp = empMap.get(balance.employee_id);
      const lastLeave = lastLeaveMap.get(balance.employee_id) ?? null;
      const lastTicket = lastTicketMap.get(balance.employee_id) ?? null;
      const isTerminated = emp?.status === 'ended' || emp?.sponsorship_status === 'terminated';

      return {
        ...balance,
        join_date: emp?.join_date ?? null,
        last_leave_end_date: lastLeave,
        last_ticket_date: lastTicket,
        is_terminated: isTerminated,
        employee_status: emp?.status ?? null,
      };
    });

    // Keep terminated employees with an unsettled balance visible so HR can complete Article 111 settlement.
    return balances.filter((balance) => {
      const emp = empMap.get(balance.employee_id);
      if (emp && !isOperationallyVisibleEmployee(emp)) {
        return balance.is_terminated === true && balance.available_days !== 0;
      }
      return true;
    });
  },

  getEmployeeLedger: async (employeeId: string): Promise<LeaveLedgerEntry[]> => {
    const { data, error } = await sb
      .from('leave_ledger')
      .select('id, employee_id, entry_date, days, source, ref_id, note, created_by, created_at')
      .eq('employee_id', employeeId)
      .order('entry_date', { ascending: false })
      .order('created_at', { ascending: false });
    if (error) handleSupabaseError(error, 'leaveService.getEmployeeLedger');
    return ((data ?? []) as Record<string, unknown>[]).map(mapLedgerEntry);
  },

  getLeaveTypes: async (): Promise<LeaveTypeRow[]> => {
    const { data, error } = await sb
      .from('leave_types')
      .select('id, code, name_ar, name_en, is_paid, affects_balance, requires_attachment, max_days_per_year, is_active, sort_order')
      .eq('is_active', true)
      .order('sort_order');
    if (error) handleSupabaseError(error, 'leaveService.getLeaveTypes');
    return (data ?? []) as LeaveTypeRow[];
  },

  getActivePolicy: async (): Promise<LeavePolicyRow | null> => {
    const { data, error } = await sb
      .from('leave_policies')
      .select('id, name, days_before_threshold, days_after_threshold, seniority_threshold_years, max_carryover_days, carryover_expiry_months, count_weekly_rest, extend_on_holiday, flight_ticket_cycle_years, is_active')
      .eq('is_active', true)
      .maybeSingle();
    if (error) handleSupabaseError(error, 'leaveService.getActivePolicy');
    return (data as LeavePolicyRow | null) ?? null;
  },

  getHolidays: async (): Promise<PublicHolidayRow[]> => {
    const { data, error } = await sb
      .from('public_holidays')
      .select('id, name_ar, start_date, end_date, is_active')
      .eq('is_active', true)
      .order('start_date');
    if (error) handleSupabaseError(error, 'leaveService.getHolidays');
    return (data ?? []) as PublicHolidayRow[];
  },

  /**
   * يقيّد الأرصدة الافتتاحية دفعة واحدة عند إدخال الشركة للنظام.
   *
   * الدفتر يحمل فهرساً فريداً يمنع أكثر من رصيد افتتاحي واحد لكل موظف، فإعادة
   * تشغيل الاستيراد لا تضاعف أرصدة أُدخلت من قبل — تفشل الدفعة بدل أن تُضاعف
   * بصمت. الخطأ يُمرَّر للمستدعي ليعرض من تكرّر بدل ابتلاعه.
   */
  insertOpeningBalances: async (rows: OpeningBalanceInput[]): Promise<number> => {
    if (rows.length === 0) return 0;
    const payload = rows.map((row) => ({
      employee_id: row.employee_id,
      entry_date: todayISO(),
      days: row.days,
      source: 'opening',
      note: row.note ?? 'رصيد افتتاحي عند بدء استخدام النظام',
    }));
    const { error } = await sb.from('leave_ledger').insert(payload);
    if (error) handleSupabaseError(error, 'leaveService.insertOpeningBalances');
    return rows.length;
  },

  /**
   * تصحيح إداري. لا يوجد تعديل ولا حذف في الدفتر — الجدول append-only بـ trigger
   * على مستوى المحرك — فالتصحيح يُقيَّد كحركة معاكسة تبقى ظاهرة في الكشف.
   */
  addAdjustment: async (
    employeeId: string,
    days: number,
    note: string,
  ): Promise<void> => {
    const { error } = await rpc('add_leave_adjustment', {
      p_employee_id: employeeId,
      p_days: days,
      p_note: note,
    });
    if (error) handleSupabaseError(error, 'leaveService.addAdjustment');
  },

  getRequests: async (): Promise<LeaveRequestRow[]> => {
    const rows = await fetchAllPagesOrThrow('leaveService.getRequests', (offset, limit) => sb
      .from('leave_requests')
      .select('*, employees(name, national_id, job_title)')
      .order('created_at', { ascending: false })
      // created_at can tie (bulk inserts); `id` keeps offset paging deterministic.
      .order('id', { ascending: false })
      .range(offset, offset + limit - 1));
    return (rows as Record<string, unknown>[]).map((row) => {
      const reasonStr = typeof row.reason === 'string' ? row.reason : '';
      const legacyHasTicket = hasLegacyTicketMarker(reasonStr);
      const hasTicket = Boolean(row.includes_flight_ticket || legacyHasTicket);

      let ticketStatus: FlightTicketRequestStatus = 'none';
      if (row.flight_ticket_status && row.flight_ticket_status !== 'none') {
        ticketStatus = row.flight_ticket_status as FlightTicketRequestStatus;
      } else if (hasTicket) {
        // دعم رجعي للطلبات القديمة قبل الترحيلة
        ticketStatus = inferLegacyTicketStatus(row.status);
      }

      return {
        ...(row as unknown as LeaveRequestRow),
        calendar_days: num(row.calendar_days),
        holiday_extension_days: num(row.holiday_extension_days),
        deducted_days: num(row.deducted_days),
        includes_flight_ticket: hasTicket,
        flight_ticket_status: ticketStatus,
        flight_ticket_issued_at: (row.flight_ticket_issued_at as string | null) ?? null,
        flight_ticket_notes: (row.flight_ticket_notes as string | null) ?? null,
      };
    });
  },

  createRequest: async (input: LeaveRequestInput): Promise<void> => {
    const ticketTag = input.includes_flight_ticket ? '[تذكرة طيران: مطلوبة]' : '';
    const ticketNote = input.flight_ticket_notes ? `(ملاحظة التذكرة: ${input.flight_ticket_notes})` : '';
    const fullReason = [ticketTag, ticketNote, input.reason].filter(Boolean).join(' ').trim() || null;

    const { error } = await sb.from('leave_requests').insert({
      employee_id: input.employee_id,
      leave_type_id: input.leave_type_id,
      start_date: input.start_date,
      end_date: input.end_date,
      calendar_days: input.calendar_days,
      holiday_extension_days: input.holiday_extension_days,
      deducted_days: input.deducted_days,
      reason: fullReason,
      includes_flight_ticket: Boolean(input.includes_flight_ticket),
      flight_ticket_status: input.includes_flight_ticket ? 'requested' : 'none',
      flight_ticket_notes: input.flight_ticket_notes ?? null,
      flight_ticket_issued_at: null,
      ...travelColumns({
        is_travel: Boolean(input.is_travel),
        exit_reentry_visa_no: input.exit_reentry_visa_no ?? null,
        exit_reentry_visa_expiry: input.exit_reentry_visa_expiry ?? null,
      }),
    });
    if (error) handleSupabaseError(error, 'leaveService.createRequest');
  },

  /**
   * الإجازات المعتمدة التي تهم «من غائب عن التشغيل»: كل ما لم تُسجَّل مباشرته،
   * وما انتهى خلال آخر 30 يوماً (للسجل)، وما يبدأ خلال 30 يوماً قادمة.
   */
  getApprovedAbsenceRequests: async (today: string): Promise<AbsenceRequest[]> => {
    const rows = await fetchAllPagesOrThrow('leaveService.getApprovedAbsenceRequests', (offset, limit) => sb
      .from('leave_requests')
      .select('id, employee_id, leave_type_id, status, start_date, end_date, returned_on, is_travel, exit_reentry_visa_no, exit_reentry_visa_expiry, return_note, employees!inner(name, status)')
      .eq('status', 'approved')
      // مثل شريحة التنبيهات: مندوب انتهت خدمته أثناء إجازته لا يبقى «متأخراً» للأبد.
      .eq('employees.status', 'active')
      .lte('start_date', shiftDays(today, ABSENCE_WINDOW_DAYS))
      .or(`returned_on.is.null,end_date.gte.${shiftDays(today, -ABSENCE_WINDOW_DAYS)}`)
      .order('start_date', { ascending: true })
      .order('id', { ascending: true })
      .range(offset, offset + limit - 1));
    return (rows as Record<string, unknown>[]).map((row) => {
      const employee = row.employees as { name?: string | null } | null;
      return {
        id: String(row.id),
        employee_id: String(row.employee_id),
        employee_name: employee?.name ?? '',
        leave_type_id: (row.leave_type_id as string | undefined) ?? undefined,
        status: row.status as AbsenceRequest['status'],
        start_date: String(row.start_date),
        end_date: String(row.end_date),
        returned_on: (row.returned_on as string | null) ?? null,
        is_travel: Boolean(row.is_travel),
        exit_reentry_visa_no: (row.exit_reentry_visa_no as string | null) ?? null,
        exit_reentry_visa_expiry: (row.exit_reentry_visa_expiry as string | null) ?? null,
        return_note: (row.return_note as string | null) ?? null,
      };
    });
  },

  /** يسجّل المباشرة، أو يتراجع عنها حين returnedOn = null. */
  recordReturn: async (requestId: string, returnedOn: string | null, note?: string): Promise<void> => {
    const { error } = await rpc('record_leave_return', {
      p_request_id: requestId,
      p_returned_on: returnedOn,
      p_note: returnedOn === null ? null : (note ?? null),
    });
    if (error) handleSupabaseError(error, 'leaveService.recordReturn');
  },

  /** أعمدة وصفية: leave_requests_guard_transition يسمح بتعديلها بعد الاعتماد. */
  updateTravelDetails: async (requestId: string, input: LeaveTravelDetailsInput): Promise<void> => {
    const { error } = await sb.from('leave_requests').update(travelColumns(input)).eq('id', requestId);
    if (error) handleSupabaseError(error, 'leaveService.updateTravelDetails');
  },

  updateFlightTicketStatus: async (
    requestId: string,
    status: FlightTicketRequestStatus,
    notes?: string,
    issuedAt?: string,
  ): Promise<void> => {
    const payload: Record<string, unknown> = {
      flight_ticket_status: status,
      flight_ticket_notes: notes ?? null,
      flight_ticket_issued_at: status === 'issued' ? (issuedAt ?? new Date().toISOString()) : null,
    };
    const { error } = await sb.from('leave_requests').update(payload).eq('id', requestId);
    if (error) handleSupabaseError(error, 'leaveService.updateFlightTicketStatus');
  },

  /*
   * الاعتماد والرفض والإلغاء تمر عبر دوال قاعدة البيانات لا عبر UPDATE مباشر.
   * الاعتماد يغيّر الحالة ويقيّد الخصم معاً، وتنفيذهما كنداءين من المتصفح يترك
   * ثغرة: انقطاع بينهما يُنتج طلباً معتمداً بلا خصم. الدالة تضمن المعاملة الواحدة
   * وتقفل الصف فتمنع اعتماداً مزدوجاً من مراجعَين متزامنَين.
   */
  approveRequest: async (requestId: string, note?: string): Promise<void> => {
    const { error } = await rpc('approve_leave_request', {
      p_request_id: requestId,
      p_note: note ?? null,
    });
    if (error) handleSupabaseError(error, 'leaveService.approveRequest');
  },

  rejectRequest: async (requestId: string, note?: string): Promise<void> => {
    const { error } = await rpc('reject_leave_request', {
      p_request_id: requestId,
      p_note: note ?? null,
    });
    if (error) handleSupabaseError(error, 'leaveService.rejectRequest');
  },

  cancelRequest: async (requestId: string, note?: string): Promise<void> => {
    const { error } = await rpc('cancel_leave_request', {
      p_request_id: requestId,
      p_note: note ?? null,
    });
    if (error) handleSupabaseError(error, 'leaveService.cancelRequest');
  },

  /**
   * تصفية رصيد الإجازات عند انتهاء الخدمة (المادة 111) — تُصفِّر الرصيد بقيد
   * `encashment` وتعيد المبلغ المستحق.
   *
   * الأجر اليومي يُمرَّر صراحةً ولا يُشتق داخل قاعدة البيانات: راتب المندوب
   * الأساسي لا يمثّل أجره الفعلي عندما يكون بالقطعة، وأساس احتسابه قرار إداري.
   */
  settleBalance: async (
    employeeId: string,
    dailyWage: number,
    note?: string,
  ): Promise<number> => {
    const { data, error } = await rpc('settle_leave_balance', {
      p_employee_id: employeeId,
      p_daily_wage: dailyWage,
      p_note: note ?? null,
    });
    if (error) handleSupabaseError(error, 'leaveService.settleBalance');
    return num(data);
  },
};
