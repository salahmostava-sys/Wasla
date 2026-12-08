import {
  addMonths,
  addYears,
  differenceInCalendarDays,
  differenceInCalendarMonths,
  differenceInCalendarYears,
  format,
  isBefore,
  isValid,
  parseISO,
  startOfDay,
} from "date-fns";
import i18n from "@app/i18n";
import { LEFT_COMPANY_SPONSORSHIP_STATUSES } from "./employeeVisibility";
import { getNextMonthlyRentalDueDate } from "@shared/lib/vehicleRental";
import {
  absenceState,
  daysLate,
  daysUntilReturn,
  daysUntilVisaExpiry,
  expectedReturnDate,
  isReturningSoon,
  isVisaWarning,
  type AbsenceRequest,
} from "@shared/lib/leaveAbsence";

const ISO_DATE_FORMAT = "yyyy-MM-dd";

/**
 * نصوص التنبيهات المُولَّدة تُترجم عبر نسخة i18n المفردة: هذا الملف طبقة بيانات لا JSX، ولا `t`
 * يُمرَّر إليه. تُقرأ عند البناء، والاستعلام يُعاد بناؤه عند تبديل اللغة لأن مفتاح react-query
 * لا يتغيّر لكن المكوّنات تُعاد رسمها من الكاش — فتظل الأوصاف بلغة لحظة الجلب حتى الجلب التالي.
 */
const translate = (key: string, options?: Record<string, unknown>): string => i18n.t(key, options ?? {});

export interface Alert {
  id: string;
  type: string;
  entityName: string;
  dueDate: string;
  daysLeft: number;
  severity: "urgent" | "warning" | "info";
  resolved: boolean;
  persisted?: boolean;
  persistedId?: string;
  sourceKey?: string;
  entityId?: string | null;
  entityType?: string | null;
  workflowStatus?: "open" | "in_progress" | "snoozed" | "resolved";
  assignedTo?: string | null;
  assignedName?: string | null;
  estimatedCost?: number | null;
  resolutionNote?: string | null;
  snoozedUntil?: string | null;
  residencyRenewalCost?: number | null;
  residencyRenewalCostPeriod?: "monthly" | "yearly" | null;
  commercialRecordName?: string | null;
  /**
   * مدة التجديد كبيانات لا كنص: التسمية كانت تُترجم لحظة الجلب وتُخزَّن في كاش react-query،
   * فتبديل اللغة يترك «3 شهر» عربية وسط واجهة إنجليزية حتى الجلب التالي. البطاقة تترجمها الآن
   * عند الرسم، فتتبع اللغة فوراً.
   */
  renewalDurationUnit?: "month" | "year" | null;
  renewalDurationCount?: number | null;
  description?: string | null;
}

export type EmployeeAlertRow = {
  id: string;
  name: string;
  commercial_record?: string | null;
  residency_expiry: string | null;
  probation_end_date: string | null;
  health_insurance_expiry?: string | null;
  license_expiry?: string | null;
  sponsorship_status?: string | null;
  status?: string | null;
};

export type AbscondedEmployeeAlertRow = {
  id: string;
  name: string;
  sponsorship_status?: string | null;
  vehicle_assignments?: {
    end_date: string | null;
    vehicles: { plate_number: string; type: string } | null;
  }[] | null;
  employee_apps?: {
    status: string | null;
    apps: { name: string | null } | null;
  }[] | null;
};

export type VehicleExpiryRow = {
  id: string;
  plate_number: string;
  insurance_expiry: string | null;
  authorization_expiry: string | null;
};

export type VehicleRentalAlertRow = {
  id: string;
  plate_number: string;
  rental_start_date: string | null;
  rental_monthly_amount: number | null;
  status: string;
};

export type PlatformAccountAlertRow = {
  id: string;
  account_username: string;
  iqama_expiry_date: string | null;
  app_id: string;
  apps?: { name?: string | null } | null;
};

export type PersistedAlertRow = {
  id: string;
  type: string;
  due_date: string | null;
  is_resolved: boolean | null;
  message: string | null;
  details: Record<string, unknown> | null;
  entity_id?: string | null;
  entity_type?: string | null;
  source_key?: string | null;
  status?: "open" | "in_progress" | "snoozed" | "resolved" | null;
  assigned_to?: string | null;
  estimated_cost?: number | null;
  resolution_note?: string | null;
  snoozed_until?: string | null;
  assigned_profile?: { name?: string | null; email?: string | null } | null;
};

/** صف من جزء `leave_returns` في alerts_page_data_rpc: إجازة معتمدة لم تُسجَّل مباشرتها. */
export type LeaveReturnAlertRow = {
  id: string;
  employee_id: string;
  employee_name: string;
  start_date: string;
  end_date: string;
  is_travel: boolean;
  exit_reentry_visa_expiry: string | null;
};

export type LowStockSparePartAlertRow = {
  id: string;
  name_ar: string;
  stock_quantity: number;
  min_stock_alert: number;
  unit: string;
};

export type CommercialRecordRenewalCostRow = {
  name: string;
  residency_renewal_monthly_cost: number | null;
  residency_renewal_cost_period?: "monthly" | "yearly" | null;
};

const commercialRecordKey = (value: string | null | undefined) => (value ?? "").trim().toLocaleLowerCase();

type ResidencyRenewalQuote = {
  cost: number | null;
  period: "monthly" | "yearly" | null;
  durationUnit: "month" | "year" | null;
  durationCount: number | null;
};

const getRequiredMonthlyRenewalMonths = (expiryDate: Date, today: Date) => {
  const elapsedCalendarMonths = Math.max(0, differenceInCalendarMonths(today, expiryDate));
  const renewalBoundary = addMonths(expiryDate, elapsedCalendarMonths);
  const monthsUntilValid = isBefore(renewalBoundary, startOfDay(today))
    ? elapsedCalendarMonths + 1
    : Math.max(1, elapsedCalendarMonths);
  return Math.max(3, Math.ceil(monthsUntilValid / 3) * 3);
};

const getRequiredYearlyRenewals = (expiryDate: Date, today: Date) => {
  const elapsedCalendarYears = Math.max(0, differenceInCalendarYears(today, expiryDate));
  const renewalBoundary = addYears(expiryDate, elapsedCalendarYears);
  return isBefore(renewalBoundary, startOfDay(today))
    ? elapsedCalendarYears + 1
    : Math.max(1, elapsedCalendarYears);
};

const getDaysLeft = (dateValue: string, today: Date): number | null => {
  const date = parseISO(dateValue);
  if (!isValid(date)) return null;
  return differenceInCalendarDays(date, startOfDay(today));
};

const getResidencyRenewalCost = (
  emp: EmployeeAlertRow,
  renewalCostByRecord: Map<string, CommercialRecordRenewalCostRow>,
  today: Date,
): ResidencyRenewalQuote => {
  const record = renewalCostByRecord.get(commercialRecordKey(emp.commercial_record));
  const rawCost = record?.residency_renewal_monthly_cost ?? null;
  if (rawCost === null || !Number.isFinite(rawCost) || rawCost < 0 || !emp.residency_expiry) {
    return { cost: null, period: null, durationUnit: null, durationCount: null };
  }

  const period = record?.residency_renewal_cost_period === "yearly" ? "yearly" : "monthly";
  const expiryDate = parseISO(emp.residency_expiry);
  if (period === "yearly") {
    const renewalYears = getRequiredYearlyRenewals(expiryDate, today);
    return {
      cost: rawCost * renewalYears,
      period,
      durationUnit: "year",
      durationCount: renewalYears,
    };
  }

  const renewalMonths = getRequiredMonthlyRenewalMonths(expiryDate, today);
  return {
    cost: rawCost * renewalMonths,
    period,
    durationUnit: "month",
    durationCount: renewalMonths,
  };
};

const getStandardSeverity = (daysLeft: number): Alert["severity"] => {
  if (daysLeft <= 7) return "urgent";
  if (daysLeft <= 14) return "warning";
  return "info";
};

const getProbationSeverity = (daysLeft: number): Alert["severity"] => {
  if (daysLeft < 0) return "info";
  if (daysLeft <= 7) return "urgent";
  return "warning";
};

const shouldSkipEmployeeExpiryAlerts = (emp: EmployeeAlertRow) => {
  if (emp.status && emp.status.toLowerCase() !== 'active') {
    return true;
  }

  return Boolean(
    emp.sponsorship_status
    && (LEFT_COMPANY_SPONSORSHIP_STATUSES as readonly string[]).includes(emp.sponsorship_status.toLowerCase()),
  );
};

const buildResidencyAlert = (
  emp: EmployeeAlertRow,
  today: Date,
  renewalCostByRecord: Map<string, CommercialRecordRenewalCostRow>
): Alert | null => {
  if (!emp.residency_expiry) return null;
  const daysLeft = getDaysLeft(emp.residency_expiry, today);
  if (daysLeft === null) return null;
  const renewal = getResidencyRenewalCost(emp, renewalCostByRecord, today);
  return {
    id: `res-${emp.id}`,
    sourceKey: `res-${emp.id}`,
    entityId: emp.id,
    entityType: "employee",
    type: "residency",
    entityName: emp.name,
    dueDate: emp.residency_expiry,
    daysLeft,
    severity: getStandardSeverity(daysLeft),
    resolved: false,
    residencyRenewalCost: renewal.cost,
    residencyRenewalCostPeriod: renewal.period,
    commercialRecordName: emp.commercial_record?.trim() || null,
    renewalDurationUnit: renewal.durationUnit,
    renewalDurationCount: renewal.durationCount,
  };
};

type EmployeeDateAlertInput = {
  id: string;
  type: string;
  employee: EmployeeAlertRow;
  dueDate: string | null | undefined;
  today: Date;
  severityForDays: (daysLeft: number) => Alert["severity"];
};

const buildEmployeeDateAlert = ({
  id,
  type,
  employee,
  dueDate,
  today,
  severityForDays,
}: EmployeeDateAlertInput): Alert | null => {
  if (!dueDate) return null;
  const daysLeft = getDaysLeft(dueDate, today);
  if (daysLeft === null) return null;
  return {
    id,
    sourceKey: id,
    entityId: id.slice(id.indexOf("-") + 1),
    entityType: "employee",
    type,
    entityName: employee.name,
    dueDate,
    daysLeft,
    severity: severityForDays(daysLeft),
    resolved: false,
    commercialRecordName: employee.commercial_record?.trim() || null,
  };
};

const pushIfDue = (out: Alert[], alert: Alert | null, threshold: string) => {
  if (alert && alert.dueDate <= threshold) {
    out.push(alert);
  }
};

/** عدد الأيام قبل تاريخ استحقاق الإيجار لإظهار التنبيه */
const RENTAL_ALERT_LEAD_DAYS = 5;

const getRentalSeverity = (daysLeft: number): Alert["severity"] => {
  if (daysLeft <= 1) return "urgent";
  if (daysLeft <= 3) return "warning";
  return "info";
};

const pushVehicleRentalAlerts = (
  out: Alert[],
  vehicles: VehicleRentalAlertRow[] | null | undefined,
  today: Date
) => {
  if (!vehicles?.length) return;
  for (const v of vehicles) {
    if (v.status !== "rental" || !v.rental_start_date) continue;
    const dueDate = getNextMonthlyRentalDueDate(v.rental_start_date, today);
    if (!dueDate) continue;
    const dueDateStr = format(dueDate, ISO_DATE_FORMAT);
    const daysLeft = differenceInCalendarDays(dueDate, today);
    // إظهار التنبيه فقط متى كان الاستحقاق خلال نافذة RENTAL_ALERT_LEAD_DAYS
    if (daysLeft > RENTAL_ALERT_LEAD_DAYS) continue;
    out.push({
      id: `rental-${v.id}`,
      sourceKey: `rental-${v.id}`,
      entityId: v.id,
      entityType: "vehicle",
      type: "vehicle_rental",
      entityName: vehicleAlertName(v.plate_number),
      description: translate("alertBuilderRentalDue"),
      dueDate: dueDateStr,
      daysLeft,
      severity: getRentalSeverity(daysLeft),
      resolved: false,
      estimatedCost: v.rental_monthly_amount,
    });
  }
};

const pushEmployeeExpiryAlerts = (
  generatedAlerts: Alert[],
  emp: EmployeeAlertRow,
  threshold: string,
  today: Date,
  renewalCostByRecord: Map<string, CommercialRecordRenewalCostRow>
) => {
  if (shouldSkipEmployeeExpiryAlerts(emp)) return;

  pushIfDue(generatedAlerts, buildResidencyAlert(emp, today, renewalCostByRecord), threshold);
  pushIfDue(generatedAlerts, buildEmployeeDateAlert({ id: `prob-${emp.id}`, type: "probation", employee: emp, dueDate: emp.probation_end_date, today, severityForDays: getProbationSeverity }), threshold);
  pushIfDue(generatedAlerts, buildEmployeeDateAlert({ id: `hi-${emp.id}`, type: "health_insurance", employee: emp, dueDate: emp.health_insurance_expiry, today, severityForDays: getStandardSeverity }), threshold);
  pushIfDue(generatedAlerts, buildEmployeeDateAlert({ id: `lic-${emp.id}`, type: "driving_license", employee: emp, dueDate: emp.license_expiry, today, severityForDays: getStandardSeverity }), threshold);
};

const vehicleTypeLabel = (type: string | null | undefined): string => {
  if (type === "motorcycle") return translate("alertBuilderVehicleMotorcycle");
  if (type === "car") return translate("alertBuilderVehicleCar");
  return type?.trim() ? type : translate("alertBuilderVehicleGeneric");
};

const vehicleAlertName = (plateNumber: string): string =>
  translate("alertBuilderVehicleName", { plate: plateNumber });

const pushAbscondedSummaryAlerts = (
  out: Alert[],
  rows: AbscondedEmployeeAlertRow[] | null | undefined,
  today: Date
) => {
  if (!rows?.length) return;
  const dueDate = format(today, ISO_DATE_FORMAT);
  for (const emp of rows) {
    const openAssignments = (emp.vehicle_assignments ?? []).filter((va) => !va.end_date);
    const custodyParts = openAssignments
      .map((va) => va.vehicles)
      .filter((v): v is NonNullable<typeof v> => Boolean(v))
      .map((v) => `${vehicleTypeLabel(v.type)} ${v.plate_number}`);
    // موظف هروب بلا عهدة مركبة مفتوحة لا يحتاج متابعة — لا شيء لاسترجاعه منه.
    if (!custodyParts.length) continue;
    const separator = translate("alertBuilderListSeparator");
    const custody = custodyParts.join(separator);

    const platformNames = (emp.employee_apps ?? [])
      .filter((ea) => (ea.status ?? "").toLowerCase() === "active")
      .map((ea) => ea.apps?.name)
      .filter((n): n is string => Boolean(n?.trim()));
    const platforms = platformNames.length > 0
      ? translate("alertBuilderActivePlatforms", { names: platformNames.join(separator) })
      : translate("alertBuilderNoActivePlatform");

    out.push({
      id: `absconded-${emp.id}`,
      sourceKey: `absconded-${emp.id}`,
      entityId: emp.id,
      entityType: "employee",
      type: "employee_absconded",
      entityName: emp.name,
      description: translate("alertBuilderAbscondedDescription", { custody, platforms }),
      dueDate,
      daysLeft: 0,
      severity: "urgent",
      resolved: false,
    });
  }
};

const pushVehicleExpiryAlerts = (
  out: Alert[],
  vehicles: VehicleExpiryRow[] | null | undefined,
  threshold: string,
  today: Date
) => {
  if (!vehicles?.length) return;
  for (const v of vehicles) {
    if (v.insurance_expiry && v.insurance_expiry <= threshold) {
      const days = getDaysLeft(v.insurance_expiry, today);
      if (days === null) continue;
      out.push({
        id: `ins-${v.id}`,
        sourceKey: `ins-${v.id}`,
        entityId: v.id,
        entityType: "vehicle",
        type: "insurance",
        entityName: vehicleAlertName(v.plate_number),
        dueDate: v.insurance_expiry,
        daysLeft: days,
        severity: getStandardSeverity(days),
        resolved: false,
      });
    }
    if (v.authorization_expiry && v.authorization_expiry <= threshold) {
      const days = getDaysLeft(v.authorization_expiry, today);
      if (days === null) continue;
      out.push({
        id: `auth-${v.id}`,
        sourceKey: `auth-${v.id}`,
        entityId: v.id,
        entityType: "vehicle",
        type: "authorization",
        entityName: vehicleAlertName(v.plate_number),
        dueDate: v.authorization_expiry,
        daysLeft: days,
        severity: getStandardSeverity(days),
        resolved: false,
      });
    }
  }
};

const pushPlatformAccountAlerts = (out: Alert[], rows: PlatformAccountAlertRow[], today: Date) => {
  for (const acc of rows) {
    if (!acc.iqama_expiry_date) continue;
    const days = getDaysLeft(acc.iqama_expiry_date, today);
    if (days === null) continue;
    const appName = acc.apps?.name ?? translate("alertBuilderPlatformFallback");
    const expiryFormatted = format(parseISO(acc.iqama_expiry_date), "dd/MM/yyyy");
    out.push({
      id: `pla-${acc.id}`,
      sourceKey: `pla-${acc.id}`,
      entityId: acc.id,
      entityType: "platform_account",
      type: "platform_account",
      entityName: `${acc.account_username} — ${appName}`,
      description: translate("alertBuilderPlatformAccountDescription", { date: expiryFormatted }),
      dueDate: acc.iqama_expiry_date,
      daysLeft: days,
      severity: getStandardSeverity(days),
      resolved: false,
    });
  }
};

/**
 * أنواع لا يحمل تاريخ استحقاقها معنى تقويمياً — يُولَّد من `today` فيتغيّر كل يوم. مطابقة
 * «نفس المناسبة» بالتاريخ تفشل معها دائماً، فتُطابق بـ sourceKey وحده، وإلا لظهر التنبيه
 * المُولَّد ونسخته المحفوظة معاً بنفس الـ id كل يوم بعد أول حسم أو إسناد.
 */
const OCCURRENCE_AGNOSTIC_TYPES = new Set(["employee_absconded"]);
const HIDDEN_ALERT_TYPES = new Set(["employee_absconded"]);

/**
 * A snooze whose date has passed is over: the alert is back to being open work.
 * Showing it as «مؤجل حتى» a past date made it look handled when it was not.
 */
const resolvePersistedWorkflow = (a: PersistedAlertRow, today: Date) => {
  const storedStatus = a.status ?? (a.is_resolved ? "resolved" : "open");
  const snoozeExpired = storedStatus === "snoozed"
    && Boolean(a.snoozed_until)
    && String(a.snoozed_until) < format(today, ISO_DATE_FORMAT);
  return { storedStatus, workflowStatus: snoozeExpired ? "open" : storedStatus, snoozeExpired };
};

const pushPersistedDbAlerts = (out: Alert[], rows: PersistedAlertRow[], today: Date) => {
  for (const a of rows) {
    const dueDate = a.due_date ?? format(today, ISO_DATE_FORMAT);
    const daysLeft = getDaysLeft(dueDate, today) ?? 0;
    const details = a.details ?? {};
    const detailsEmployeeName = typeof details.employee_name === "string" ? details.employee_name : null;
    const entityName = detailsEmployeeName ?? a.message ?? "—";
    const { storedStatus, workflowStatus, snoozeExpired } = resolvePersistedWorkflow(a, today);
    const generatedAlert = a.source_key
      ? out.find((candidate) => candidate.sourceKey === a.source_key)
      : undefined;
    const workflowFields = {
      persisted: true,
      persistedId: a.id,
      workflowStatus,
      assignedTo: a.assigned_to ?? null,
      assignedName: a.assigned_profile?.name ?? a.assigned_profile?.email ?? null,
      estimatedCost: a.estimated_cost ?? null,
      resolutionNote: a.resolution_note ?? null,
      snoozedUntil: snoozeExpired ? null : (a.snoozed_until ?? null),
      resolved: workflowStatus === "resolved" || !!a.is_resolved,
    };

    const isLegacySnooze = storedStatus === "snoozed" && a.snoozed_until === a.due_date;
    const isSameOccurrence = !a.due_date
      || a.due_date === generatedAlert?.dueDate
      || isLegacySnooze
      || OCCURRENCE_AGNOSTIC_TYPES.has(a.type);

    if (generatedAlert && isSameOccurrence) {
      Object.assign(generatedAlert, workflowFields, {
        estimatedCost: a.estimated_cost ?? generatedAlert.estimatedCost ?? null,
      });
      continue;
    }

    out.push({
      id: generatedAlert ? a.id : (a.source_key ?? a.id),
      sourceKey: a.source_key ?? undefined,
      entityId: a.entity_id ?? null,
      entityType: a.entity_type ?? null,
      type: a.type,
      entityName,
      dueDate,
      daysLeft,
      severity: getStandardSeverity(daysLeft),
      ...workflowFields,
    });
  }
};

/**
 * شبكة أمان: الصفحة ترسم بـ `key={alert.id}`، ومفتاح مكرر يعني بطاقتين متطابقتين وتحذير React —
 * ولو كانت إحداهما محسومة لبقيت الأخرى نشطة أبداً. الترتيب أعلاه يمنع ذلك؛ هذا يمنع تكرار الغلطة.
 * تُقدَّم النسخة الحاملة لصف محفوظ لأنها هي التي تحمل حالة المتابعة.
 */
const dedupeAlertsById = (alerts: Alert[]): Alert[] => {
  const byId = new Map<string, Alert>();
  for (const alert of alerts) {
    const existing = byId.get(alert.id);
    if (!existing || (!existing.persisted && alert.persisted)) {
      byId.set(alert.id, alert);
    }
  }
  return [...byId.values()];
};

export type AlertSourceResponses = {
  employeesRes: { data: EmployeeAlertRow[] | null };
  vehiclesRes: { data: VehicleExpiryRow[] | null };
  platformAccountsRes: { data: PlatformAccountAlertRow[] | null };
  dbAlertsRes: { data: PersistedAlertRow[] | null };
  sparePartsRes: { data: LowStockSparePartAlertRow[] | null };
  abscondedRes: { data: AbscondedEmployeeAlertRow[] | null };
  commercialRecordsRes: { data: CommercialRecordRenewalCostRow[] | null };
  rentalVehiclesRes: { data: VehicleRentalAlertRow[] | null };
  /** اختياري: مصادر قديمة/اختبارات لا تحمل الجزء تعني «لا إجازات للمتابعة». */
  leaveReturnsRes?: { data: LeaveReturnAlertRow[] | null };
};

const leaveAlertBase = (row: LeaveReturnAlertRow, id: string) => ({
  id,
  sourceKey: id,
  entityId: row.employee_id,
  entityType: "employee",
  entityName: row.employee_name,
  resolved: false,
});

/**
 * «راجع قريباً» و«متأخر عن العودة» و«تأشيرة خروج وعودة قاربت الانتهاء» — القواعد
 * نفسها التي تعرضها صفحة الإجازات (leaveAbsence). المعرّفات ثابتة لكل طلب حتى تندمج
 * فيها متابعة محفوظة (إسناد/تأجيل/حسم) بدل أن تتكرر.
 */
const pushLeaveReturnAlerts = (
  alerts: Alert[],
  rows: LeaveReturnAlertRow[] | null | undefined,
  today: Date,
) => {
  const todayIso = format(today, ISO_DATE_FORMAT);
  for (const row of rows ?? []) {
    const request: AbsenceRequest = { ...row, status: "approved", returned_on: null };
    const state = absenceState(request, todayIso);
    const dueDate = expectedReturnDate(row.end_date);
    if (state === "late") {
      alerts.push({
        ...leaveAlertBase(row, `leave-late-${row.id}`),
        type: "leave_return_overdue",
        dueDate,
        daysLeft: -daysLate(request, todayIso),
        severity: "urgent",
      });
    } else if (isReturningSoon(request, todayIso)) {
      const daysLeft = daysUntilReturn(request, todayIso);
      alerts.push({
        ...leaveAlertBase(row, `leave-due-${row.id}`),
        type: "leave_return_due",
        dueDate,
        daysLeft,
        severity: daysLeft <= 2 ? "warning" : "info",
      });
    }
    if (state && isVisaWarning(request, todayIso) && row.exit_reentry_visa_expiry) {
      const daysLeft = daysUntilVisaExpiry(request, todayIso) ?? 0;
      alerts.push({
        ...leaveAlertBase(row, `leave-visa-${row.id}`),
        type: "exit_reentry_visa",
        dueDate: row.exit_reentry_visa_expiry,
        daysLeft,
        severity: daysLeft <= 7 ? "urgent" : "warning",
      });
    }
  }
};

export function buildAlertsFromResponses(
  responses: AlertSourceResponses,
  threshold: string,
  today: Date
): Alert[] {
  const { employeesRes, vehiclesRes, platformAccountsRes, dbAlertsRes, sparePartsRes: _sparePartsRes, abscondedRes, commercialRecordsRes, rentalVehiclesRes } = responses;
  const generatedAlerts: Alert[] = [];
  const employees = employeesRes.data ?? [];
  const platformAccounts = platformAccountsRes.data ?? [];
  const dbAlerts = dbAlertsRes.data ?? [];
  const absconded = abscondedRes.data ?? [];
  const renewalCostByRecord = new Map(
    (commercialRecordsRes.data ?? [])
      .filter((record) => record.name?.trim())
      .map((record) => [commercialRecordKey(record.name), record] as const)
  );
  // كل المُولَّدات أولاً، ثم الصفوف المحفوظة — pushPersistedDbAlerts يدمج المتابعة (الإسناد/التأجيل/
  // الحسم) في التنبيه المُولَّد الموجود مسبقاً في المصفوفة، فأي مُولِّد يعمل بعده يفقد الدمج ويُنتج
  // نسخة ثانية بنفس الـ id.
  employees.forEach((emp) => pushEmployeeExpiryAlerts(generatedAlerts, emp, threshold, today, renewalCostByRecord));
  pushVehicleExpiryAlerts(generatedAlerts, vehiclesRes.data, threshold, today);
  pushVehicleRentalAlerts(generatedAlerts, rentalVehiclesRes.data, today);
  pushPlatformAccountAlerts(generatedAlerts, platformAccounts, today);
  pushAbscondedSummaryAlerts(generatedAlerts, absconded, today);
  pushLeaveReturnAlerts(generatedAlerts, responses.leaveReturnsRes?.data, today);
  // Inventory alerts disabled per user request
  pushPersistedDbAlerts(generatedAlerts, dbAlerts, today);
  const deduped = dedupeAlertsById(generatedAlerts)
    .filter((alert) => !HIDDEN_ALERT_TYPES.has(alert.type));
  deduped.sort((a, b) => a.daysLeft - b.daysLeft);
  return deduped;
}
