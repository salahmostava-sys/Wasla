/**
 * Employee Visibility Module
 *
 * Controls which employees appear in lists, attendance rosters, and salary pages.
 *
 * Rules:
 * - Absconded/terminated employees are hidden by default.
 * - They remain visible if they had activity (orders/attendance) in the target month.
 * - The `probation_end_date` field doubles as the effective exit date for absconded/terminated.
 *
 * Used by: Employees page, Orders page, Salaries page, Attendance page.
 */
export const EXCLUDED_SPONSORSHIP_STATUSES = ['absconded', 'terminated'] as const;

/**
 * Sponsorship statuses that mean the employee has left the company. Alerts use
 * this wider list than EXCLUDED_SPONSORSHIP_STATUSES (which governs rosters and
 * salaries), so no expiry alert is raised for someone who is gone.
 * Decision D11 (2026-11-03, option a): alerts use all six statuses, same as rosters.
 */
export const LEFT_COMPANY_SPONSORSHIP_STATUSES = [
  'absconded',
  'expired',
  'terminated',
  'inactive',
  'canceled',
  'final_exit',
] as const;

export type EmployeeLike = {
  id: string;
  status?: string | null;
  sponsorship_status?: string | null;
  probation_end_date?: string | null;
  job_title?: string | null;
};

export function isExcludedSponsorshipStatus(status: string | null | undefined): boolean {
  if (!status) return false;
  return (EXCLUDED_SPONSORSHIP_STATUSES as readonly string[]).includes(status);
}

const INVENTORY_KEYWORDS = ['مخزون', 'مستودع', 'inventory', 'warehouse'];

export function isInventoryJobTitle(jobTitle: string | null | undefined): boolean {
  if (!jobTitle) return false;
  const normalized = jobTitle.toLowerCase();
  return INVENTORY_KEYWORDS.some((kw) => normalized.includes(kw));
}

/**
 * Keywords that identify delivery / field rider roles.
 * Any employee whose job title matches these is treated as a rider.
 *
 * Rule: anyone whose job title does NOT match these keywords is treated as administrative.
 * This means you only need to maintain the RIDER list — all other titles are admin by default.
 *
 * ⚠️ Do NOT add admin titles here. Only delivery / field roles belong in this list.
 */
const RIDER_JOB_TITLE_KEYWORDS = [
  // ── English rider titles ────────────────────────────────────────────────────
  'rider',
  'driver',
  'delivery',
  'courier',
  'dispatch',
  'messenger',
  // ── Arabic rider titles ─────────────────────────────────────────────────────
  'مندوب',
  'سائق',
  'توصيل',
  'موصل',
  'مرسال',
];

const normalizeSalaryJobTitle = (value?: string | null) =>
  String(value ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replaceAll(/[\u064B-\u065F\u0670]/g, '')
    .replaceAll(/[إأآٱ]/g, 'ا')
    .replaceAll('ى', 'ي')
    .replaceAll('ة', 'ه')
    .replaceAll(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replaceAll(/\s+/g, ' ')
    .trim();

/** Returns true when the job title belongs to a delivery / field rider. */
export const isRiderJobTitle = (jobTitle?: string | null): boolean => {
  const normalized = normalizeSalaryJobTitle(jobTitle);
  if (!normalized) return false;
  return RIDER_JOB_TITLE_KEYWORDS.some((keyword) => normalized.includes(keyword));
};

/**
 * Returns true when the employee should be treated as administrative (non-rider).
 *
 * Rule: anyone whose job title is set AND does NOT match rider keywords is administrative.
 * Empty / null job title returns false (unknown role — won't auto-include in salary months).
 */
export const isAdministrativeJobTitle = (jobTitle?: string | null): boolean => {
  const normalized = normalizeSalaryJobTitle(jobTitle);
  if (!normalized) return false;
  return !isRiderJobTitle(jobTitle);
};

export function isEmployeeExcluded(employee: EmployeeLike): boolean {
  return (
    employee.status === 'inactive' ||
    employee.status === 'ended' ||
    isExcludedSponsorshipStatus(employee.sponsorship_status ?? null) ||
    isInventoryJobTitle(employee.job_title ?? null)
  );
}

/**
 * القاعدة الجامعة لكل الشاشات الشهرية: من له أي بيانات مسجّلة في الشهر المعروض
 * لا يُخفى من ذلك الشهر مهما كانت حالته الآن. تسجيل هروب المندوب في منتصف الشهر
 * كان يمحوه من الشهر كله ومعه بيانات الأيام التي عملها فعلاً.
 *
 * The umbrella rule for every month-scoped screen: an employee with any data
 * recorded in the displayed month is never hidden from that month, whatever
 * their status is now. Marking an escape mid-month used to erase them from the
 * whole month, taking the data for the days they did work with them.
 *
 * Which activities count is the caller's choice, because each page passes its
 * own set: most pages pass `employeeIds` (orders + shifts + attendance + salary
 * record), the orders page passes `orderEmployeeIds`. `undefined` means the
 * activity has not been fetched yet — it is not evidence of absence, so the
 * normal hiding rules apply until it arrives.
 *
 * This overrides only the *exit* reasons for hiding someone — absconded,
 * terminated, inactive, ended. It deliberately does NOT override the inventory
 * job-title rule: warehouse staff are hidden from rider screens because they
 * are not riders, which has nothing to do with which month is on screen.
 */
export function hasRecordedMonthActivity(
  employee: Pick<EmployeeLike, 'id'>,
  activeEmployeeIdsInMonth: ReadonlySet<string> | null | undefined
): boolean {
  return !!activeEmployeeIdsInMonth?.has(employee.id);
}

/**
 * Visibility rule:
 * - Keep visible if the employee has data in the target month.
 * - Otherwise hide absconded/terminated/inactive/inventory.
 */
export function isEmployeeVisibleInMonth(
  employee: EmployeeLike,
  activeEmployeeIdsInMonth: ReadonlySet<string> | null | undefined
): boolean {
  if (isInventoryJobTitle(employee.job_title ?? null)) return false;
  if (hasRecordedMonthActivity(employee, activeEmployeeIdsInMonth)) return true;

  // If they are not excluded (i.e. they are active), they should always be visible
  // so new employees can have orders assigned to them.
  return !isEmployeeExcluded(employee);
}

export function filterVisibleEmployeesInMonth<T extends EmployeeLike>(
  employees: readonly T[],
  activeEmployeeIdsInMonth: ReadonlySet<string> | null | undefined
): T[] {
  return employees.filter((e) => isEmployeeVisibleInMonth(e, activeEmployeeIdsInMonth));
}

export function isEmployeeRetainedForMonth<T extends EmployeeLike>(
  employee: T,
  activeEmployeeIdsInMonth: ReadonlySet<string> | null | undefined
): boolean {
  if (isInventoryJobTitle(employee.job_title ?? null)) return false;
  if (hasRecordedMonthActivity(employee, activeEmployeeIdsInMonth)) return true;
  if (isEmployeeExcluded(employee)) return false;
  return employee.status === 'active';
}

/**
 * صفحة الطلبات: من له طلبات في الشهر المعروض يبقى ظاهراً فيه مهما كانت حالته الآن.
 * تسجيل هروب المندوب في منتصف الشهر كان يخفيه فوراً من الشهر كله، فتختفي معه
 * طلبات الأيام التي عملها فعلاً. من لا طلبات له في الشهر يتبع قاعدة الإخفاء المعتادة.
 *
 * Orders page: a rider with orders in the displayed month keeps their row no
 * matter what their status is now. Marking an escape mid-month used to hide the
 * whole month for them, taking the days they actually worked with it. Riders
 * with no orders in the month still follow the normal hiding rule.
 *
 * `activeEmployeeIdsInMonth` here is the orders-only set (`orderEmployeeIds`),
 * so "activity" means orders, not attendance or a salary record.
 */
export function isEmployeeVisibleForOrdersMonth<T extends EmployeeLike>(
  employee: T,
  activeEmployeeIdsInMonth: ReadonlySet<string> | null | undefined
): boolean {
  // The "has data in the month" part now lives in hasRecordedMonthActivity(),
  // which both predicates below consult, so it is not repeated here.
  return (
    isEmployeeRetainedForMonth(employee, activeEmployeeIdsInMonth) &&
    isEmployeeVisibleInMonth(employee, activeEmployeeIdsInMonth)
  );
}

export function filterEmployeesForOrdersMonth<T extends EmployeeLike>(
  employees: readonly T[],
  activeEmployeeIdsInMonth: ReadonlySet<string> | null | undefined
): T[] {
  return employees.filter((e) => isEmployeeVisibleForOrdersMonth(e, activeEmployeeIdsInMonth));
}

/**
 * الرواتب الشهرية: المستبعد من الهروب/إنهاء الخدمة يُدرَج في الشهر إذا كان ما زال ضمن
 * نافذة ذلك الشهر حسب `probation_end_date` (انظر `isAttendanceRosterVisibleInMonth`)،
 * دون اشتراط وجود طلبات أو حضور. يبقى النشاط الشهري كدعم عند حالات الحواف.
 */
export function isEmployeeVisibleForSalaryMonth<T extends EmployeeLike>(
  employee: T,
  monthStartIso: string,
  activeEmployeeIdsInMonth: ReadonlySet<string> | null | undefined
): boolean {
  if (isInventoryJobTitle(employee.job_title ?? null)) return false;
  if (hasRecordedMonthActivity(employee, activeEmployeeIdsInMonth)) return true;
  if (isEmployeeExcluded(employee)) return false;

  if (activeEmployeeIdsInMonth === undefined) return true;
  return isAttendanceRosterVisibleInMonth(employee, monthStartIso);
}

export function filterRetainedEmployeesForSalaryMonth<T extends EmployeeLike>(
  employees: readonly T[],
  monthStartIso: string,
  activeEmployeeIdsInMonth: ReadonlySet<string> | null | undefined
): T[] {
  return employees.filter(
    (e) =>
      isEmployeeRetainedForMonth(e, activeEmployeeIdsInMonth) &&
      isEmployeeVisibleForSalaryMonth(e, monthStartIso, activeEmployeeIdsInMonth),
  );
}

/**
 * Unified operational visibility:
 * - Any non-excluded sponsorship status => visible.
 * - absconded/terminated => hidden once effective date starts.
 * - Effective date uses `probation_end_date` (existing business field).
 * - If effective date is missing/invalid, hide immediately (safe default).
 */
export function isOperationallyVisibleEmployee(
  employee: Pick<EmployeeLike, 'sponsorship_status' | 'probation_end_date' | 'job_title' | 'status'> & { id?: string },
  _asOfDate: Date = new Date()
): boolean {
  if (isInventoryJobTitle(employee.job_title ?? null) || employee.status === 'inactive' || employee.status === 'ended') return false;
  return !isExcludedSponsorshipStatus(employee.sponsorship_status ?? null);
}

export function filterOperationallyVisibleEmployees<T extends EmployeeLike>(
  employees: readonly T[],
  asOfDate: Date = new Date()
): T[] {
  return employees.filter((e) => isOperationallyVisibleEmployee(e, asOfDate));
}

/**
 * قائمة الحضور اليومية: يظهر المندوب في هروب/إنهاء خدمة حتى يُحدَّد تاريخ فعّال في `probation_end_date`.
 * من تاريخ الهروب/إنهاء الخدمة (شامل) لا يظهر في الحضور.
 */
export function isAttendanceRosterVisibleOnDate(
  employee: EmployeeLike,
  _asOfDate: Date
): boolean {
  if (isInventoryJobTitle(employee.job_title ?? null) || employee.status === 'inactive' || employee.status === 'ended') return false;
  return !isExcludedSponsorshipStatus(employee.sponsorship_status ?? null);
}

/**
 * السجل الشهري: يُدرَج المندوب إذا كان لا يزال ضمن القائمة التشغيلية في أي يوم داخل الشهر
 * (أي تاريخ الخروج بعد أول يوم من الشهر).
 */
export function isAttendanceRosterVisibleInMonth(
  employee: EmployeeLike,
  _monthStartIso: string,
  activeEmployeeIdsInMonth?: ReadonlySet<string> | null
): boolean {
  if (isInventoryJobTitle(employee.job_title ?? null)) return false;
  // Attendance already recorded in this month keeps the row, even when the exit
  // date was never filled in — otherwise the days they were marked present for
  // disappear from the sheet that recorded them.
  if (hasRecordedMonthActivity(employee, activeEmployeeIdsInMonth)) return true;
  return isActiveAndNotExcludedSponsorship(employee);
}

function isActiveAndNotExcludedSponsorship(employee: EmployeeLike): boolean {
  if (employee.status === 'inactive' || employee.status === 'ended') return false;
  return !isExcludedSponsorshipStatus(employee.sponsorship_status ?? null);
}

export function filterEmployeesForAttendanceMonth<T extends EmployeeLike>(
  employees: readonly T[],
  monthStartIso: string,
  activeEmployeeIdsInMonth?: ReadonlySet<string> | null
): T[] {
  return employees.filter((e) =>
    isAttendanceRosterVisibleInMonth(e, monthStartIso, activeEmployeeIdsInMonth),
  );
}

