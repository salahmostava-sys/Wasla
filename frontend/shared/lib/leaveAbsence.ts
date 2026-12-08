import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns';

/**
 * «مين غايب عن التشغيل»: حالة كل إجازة معتمدة بالنسبة لليوم.
 *
 * دوال pure تأخذ التواريخ نصوص `yyyy-MM-dd` و`today` معامل، فلا مكان لفروق
 * المناطق الزمنية. صفحة الإجازات ومُولِّد التنبيهات يقرآن القواعد نفسها من هنا،
 * لذلك يعيش الملف في shared/ (shared لا يستورد من modules وقت التشغيل).
 *
 * العودة المتوقعة = اليوم التالي لـ end_date (آخر يوم إجازة)، ولا تُخزَّن.
 */

export const RETURNING_SOON_DAYS = 7;
export const VISA_WARNING_DAYS = 14;

export type AbsenceState = 'upcoming' | 'on_leave' | 'due_today' | 'late' | 'returned';

export type AbsenceRequest = {
  id: string;
  employee_id: string;
  employee_name: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  start_date: string;
  end_date: string;
  returned_on: string | null;
  is_travel: boolean;
  exit_reentry_visa_expiry: string | null;
  leave_type_id?: string;
  exit_reentry_visa_no?: string | null;
  return_note?: string | null;
};

const ISO = 'yyyy-MM-dd';
const daysBetween = (from: string, to: string): number =>
  differenceInCalendarDays(parseISO(to), parseISO(from));

export function expectedReturnDate(endDate: string): string {
  return format(addDays(parseISO(endDate), 1), ISO);
}

export function absenceState(req: AbsenceRequest, today: string): AbsenceState | null {
  if (req.status !== 'approved') return null;
  if (req.returned_on && req.returned_on <= today) return 'returned';
  if (req.start_date > today) return 'upcoming';
  if (today <= req.end_date) return 'on_leave';
  const expected = expectedReturnDate(req.end_date);
  return today === expected ? 'due_today' : 'late';
}

export function daysLate(req: AbsenceRequest, today: string): number {
  return absenceState(req, today) === 'late' ? daysBetween(expectedReturnDate(req.end_date), today) : 0;
}

export function daysUntilReturn(req: AbsenceRequest, today: string): number {
  return daysBetween(today, expectedReturnDate(req.end_date));
}

export function isAwayNow(state: AbsenceState | null): boolean {
  return state === 'on_leave' || state === 'due_today' || state === 'late';
}

export function isReturningSoon(req: AbsenceRequest, today: string): boolean {
  const state = absenceState(req, today);
  if (state !== 'on_leave' && state !== 'due_today') return false;
  const days = daysUntilReturn(req, today);
  return days >= 0 && days <= RETURNING_SOON_DAYS;
}

export function isDepartingSoon(req: AbsenceRequest, today: string): boolean {
  return absenceState(req, today) === 'upcoming' && daysBetween(today, req.start_date) <= RETURNING_SOON_DAYS;
}

export function daysUntilVisaExpiry(req: AbsenceRequest, today: string): number | null {
  return req.exit_reentry_visa_expiry ? daysBetween(today, req.exit_reentry_visa_expiry) : null;
}

export function isVisaWarning(req: AbsenceRequest, today: string): boolean {
  if (!req.is_travel || !isAwayNow(absenceState(req, today))) return false;
  const days = daysUntilVisaExpiry(req, today);
  return days !== null && days <= VISA_WARNING_DAYS;
}

const STATE_PRIORITY: Record<AbsenceState, number> = {
  late: 0,
  due_today: 1,
  on_leave: 2,
  upcoming: 3,
  returned: 4,
};

/** The one state to show for a rider with several requests: the most urgent. */
export function primaryAbsence(
  reqs: AbsenceRequest[],
  today: string,
): { request: AbsenceRequest; state: AbsenceState } | null {
  let best: { request: AbsenceRequest; state: AbsenceState } | null = null;
  for (const request of reqs) {
    const state = absenceState(request, today);
    if (state && (!best || STATE_PRIORITY[state] < STATE_PRIORITY[best.state])) best = { request, state };
  }
  return best;
}

export type AbsenceSummary = { awayNow: number; late: number; returningSoon: number; travellingAbroad: number };

/** Counts riders, not requests: one rider with two away requests is one absence. */
export function summarizeAbsence(reqs: AbsenceRequest[], today: string): AbsenceSummary {
  const away = new Set<string>();
  const late = new Set<string>();
  const soon = new Set<string>();
  const abroad = new Set<string>();
  for (const req of reqs) {
    const state = absenceState(req, today);
    if (!isAwayNow(state)) continue;
    away.add(req.employee_id);
    if (state === 'late') late.add(req.employee_id);
    if (isReturningSoon(req, today)) soon.add(req.employee_id);
    if (req.is_travel) abroad.add(req.employee_id);
  }
  return { awayNow: away.size, late: late.size, returningSoon: soon.size, travellingAbroad: abroad.size };
}

export type FollowUpKind = 'late' | 'due_today' | 'returning_soon' | 'departing_soon';
export type FollowUpItem = { request: AbsenceRequest; kind: FollowUpKind; days: number };

const KIND_ORDER: Record<FollowUpKind, number> = { late: 0, due_today: 1, returning_soon: 2, departing_soon: 3 };

function followUpFor(req: AbsenceRequest, today: string): FollowUpItem | null {
  const state = absenceState(req, today);
  if (state === 'late') return { request: req, kind: 'late', days: daysLate(req, today) };
  if (state === 'due_today') return { request: req, kind: 'due_today', days: 0 };
  if (isReturningSoon(req, today)) return { request: req, kind: 'returning_soon', days: daysUntilReturn(req, today) };
  if (isDepartingSoon(req, today)) {
    return { request: req, kind: 'departing_soon', days: daysBetween(today, req.start_date) };
  }
  return null;
}

/** «يحتاج متابعتك»: late (most days first), due today, returning soon, departing soon (soonest first). */
export function buildFollowUps(reqs: AbsenceRequest[], today: string): FollowUpItem[] {
  return reqs
    .map((req) => followUpFor(req, today))
    .filter((item): item is FollowUpItem => item !== null)
    .sort((a, b) => {
      const byKind = KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
      if (byKind) return byKind;
      return a.kind === 'late' ? b.days - a.days : a.days - b.days;
    });
}

export type RegisterFilter = 'all' | 'on_leave' | 'late' | 'upcoming' | 'ended';

export function matchesRegisterFilter(state: AbsenceState | null, filter: RegisterFilter): boolean {
  if (!state) return false;
  switch (filter) {
    case 'all':
      return true;
    case 'on_leave':
      return state === 'on_leave' || state === 'due_today';
    case 'ended':
      return state === 'returned';
    default:
      return state === filter;
  }
}

export type AttendanceMark = { employee_id: string; date: string; status: string };

const PRESENT_STATUSES = new Set(['present', 'late']);

/**
 * أول يوم سجّل فيه الحضور المندوب حاضراً من يوم عودته المتوقعة حتى اليوم — دليل
 * أنه رجع ولم تُسجَّل مباشرته بعد. لا يُسجِّل شيئاً: يقترح فقط.
 */
export function findAttendanceReturnHint(
  req: AbsenceRequest,
  marks: AttendanceMark[],
  today: string,
): string | null {
  if (req.status !== 'approved' || (req.returned_on && req.returned_on <= today)) return null;
  const expected = expectedReturnDate(req.end_date);
  let first: string | null = null;
  for (const mark of marks) {
    if (mark.employee_id !== req.employee_id || !PRESENT_STATUSES.has(mark.status)) continue;
    if (mark.date < expected || mark.date > today) continue;
    if (!first || mark.date < first) first = mark.date;
  }
  return first;
}
