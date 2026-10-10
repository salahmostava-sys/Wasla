/**
 * أنواع نظام الإجازات.
 *
 * تُعرَّف يدوياً هنا ولا تأتي من `@services/supabase/types` لأن جداول الإجازات
 * أُنشئت في `20260810120000_leave_management_system.sql` ولم تدخل بعد الأنواع
 * المولَّدة — `npm run gen:types` يتطلب تطبيق الترحيلة على مشروع متاح.
 * بعد التوليد تصير هذه الأنواع مرآة للمولَّد ويمكن استبدالها به.
 */

/** مصدر حركة الدفتر — يطابق قيد CHECK على leave_ledger.source. */
export type LeaveSource =
  | 'opening'
  | 'accrual'
  | 'request'
  | 'carryover'
  | 'carryover_expiry'
  | 'adjustment'
  | 'encashment';

export type LeaveRequestStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export type LeaveTypeRow = {
  id: string;
  code: string;
  name_ar: string;
  name_en: string | null;
  is_paid: boolean;
  /** الإجازة السنوية وحدها true — هي التي تُخصم من رصيد المادة 109. */
  affects_balance: boolean;
  requires_attachment: boolean;
  max_days_per_year: number | null;
  is_active: boolean;
  sort_order: number;
};

export type LeavePolicyRow = {
  id: string;
  name: string;
  days_before_threshold: number;
  days_after_threshold: number;
  seniority_threshold_years: number;
  max_carryover_days: number | null;
  carryover_expiry_months: number;
  count_weekly_rest: boolean;
  extend_on_holiday: boolean;
  /** دورة استحقاق تذاكر الطيران وفق سياسة الشركة / العقد (سنوات) — منفصلة عن المادة 109. */
  flight_ticket_cycle_years?: number;
  is_active: boolean;
};

export type PublicHolidayRow = {
  id: string;
  name_ar: string;
  start_date: string;
  end_date: string;
  is_active: boolean;
};

export type LeaveLedgerEntry = {
  id: string;
  employee_id: string;
  entry_date: string;
  /** موجب = إضافة رصيد، سالب = خصم. */
  days: number;
  source: LeaveSource;
  ref_id: string | null;
  note: string | null;
  created_by: string | null;
  created_at: string;
};

/** صف من الـ VIEW public.leave_balances — مشتق من الدفتر، غير مخزَّن. */
export type LeaveBalance = {
  employee_id: string;
  employee_name: string;
  opening_days: number;
  accrued_days: number;
  carryover_days: number;
  adjustment_days: number;
  used_days: number;
  encashed_days: number;
  /** الرصيد المستقر بعد كل الحركات المقيَّدة. */
  settled_days: number;
  /** محجوز بطلبات معلّقة لم تُعتمد بعد. */
  pending_days: number;
  /** المتاح فعلياً للطلب = المستقر − المحجوز. */
  available_days: number;
  /** تاريخ مباشرة العمل للمندوب لحساب مدة الخدمة والاستحقاق وفق المادة 109. */
  join_date?: string | null;
  /** تاريخ انتهاء آخر إجازة سنوية تم التمتع بها. */
  last_leave_end_date?: string | null;
  /** تاريخ آخر تذكرة سفر صُرفت صراحة للموظف. */
  last_ticket_date?: string | null;
  /** هل انتهت خدمة الموظف وما زال رصيده ظاهراً لأغراض التصفية. */
  is_terminated?: boolean;
  /** حالة الموظف المصدرية لعرض سياق التصفية والمراجعة. */
  employee_status?: string | null;
  /** هل المندوب مستحق لتذكرة طيران حالياً. */
  has_flight_ticket_eligible?: boolean;
};

export type FlightTicketRequestStatus = 'none' | 'requested' | 'issued' | 'rejected' | 'cancelled';

export type LeaveRequestRow = {
  id: string;
  employee_id: string;
  leave_type_id: string;
  start_date: string;
  end_date: string;
  calendar_days: number;
  holiday_extension_days: number;
  deducted_days: number;
  status: LeaveRequestStatus;
  reason: string | null;
  attachment_url: string | null;
  reviewer_id: string | null;
  review_note: string | null;
  reviewed_at: string | null;
  created_by: string | null;
  created_at: string;
  employees?: { name: string; national_id: string | null; job_title: string | null } | null;
  /** هل الطلب يشمل تذكرة طيران. */
  includes_flight_ticket?: boolean;
  /** حالة تذكرة الطيران للطلب (صريحة ومستقلة عن اعتماد أيام الإجازة). */
  flight_ticket_status?: FlightTicketRequestStatus;
  /** تاريخ صرف التذكرة الفعلي الصريح. */
  flight_ticket_issued_at?: string | null;
  /** تفاصيل أو ملاحظات تذكرة السفر. */
  flight_ticket_notes?: string | null;
};

export type OpeningBalanceInput = {
  employee_id: string;
  days: number;
  note?: string | null;
};

export type LeaveRequestInput = {
  employee_id: string;
  leave_type_id: string;
  start_date: string;
  end_date: string;
  calendar_days: number;
  holiday_extension_days: number;
  deducted_days: number;
  reason?: string | null;
  /** هل الطلب يشمل تذكرة سفر. */
  includes_flight_ticket?: boolean;
  /** تفاصيل أو ملاحظات تذكرة السفر. */
  flight_ticket_notes?: string | null;
};

export const LEAVE_SOURCE_LABEL: Record<LeaveSource, string> = {
  opening: 'رصيد افتتاحي',
  accrual: 'استحقاق شهري',
  request: 'إجازة مأخوذة',
  carryover: 'مرحّل من السنة السابقة',
  carryover_expiry: 'رصيد ساقط',
  adjustment: 'تصحيح إداري',
  encashment: 'تصفية نقدية',
};

export const LEAVE_STATUS_LABEL: Record<LeaveRequestStatus, string> = {
  pending: 'بانتظار الموافقة',
  approved: 'معتمدة',
  rejected: 'مرفوضة',
  cancelled: 'ملغاة',
};

export const FLIGHT_TICKET_STATUS_LABEL: Record<FlightTicketRequestStatus, string> = {
  none: 'بدون تذكرة',
  requested: 'تذكرة مطلوبة',
  issued: 'تم صرف التذكرة',
  rejected: 'تذكرة مرفوضة',
  cancelled: 'ملغاة',
};

/** Pure presentation callback; calculations do not depend on the active UI language. */
export type LeaveTranslator = (key: string, values?: Record<string, string | number>) => string;
