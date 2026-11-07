import {
  salaryService,
  type PricingRule,
  type SalaryApprovalRecord,
  type SalaryPreviewPlatformBreakdown,
} from '@services/salaryService';
import { salaryDataService } from '@services/salaryDataService';
import { salaryDraftService } from '@services/salaryDraftService';
import {
  filterRetainedEmployeesForSalaryMonth,
  isExcludedSponsorshipStatus,
} from '@shared/lib/employeeVisibility';
import {
  getDisplayedBaseSalary,
  getPrimaryPlatformActivityCount,
  hasPlatformActivity,
  isAdministrativeJobTitle,
  toCityArabicLabel,
} from '@modules/salaries/lib/salaryUtils';
import { logError } from '@shared/lib/logger';
import { safeStr } from '@shared/lib/utils';
import type { SlipLanguage } from '@shared/lib/salarySlipTranslations';
import type {
  AppWithSchemeRow,
  OrderWithAppRow,
  PlatformSalaryMetric,
  PreparedSalaryState,
  SalaryDraftPatch,
  SalaryBaseContextData,
  SalaryRow,
  SalaryRowSnapshot,
  SchemeData,
} from '@modules/salaries/types/salary.types';
import type { WorkType } from '@shared/types/shifts';
import {
  getSalaryPaymentEligibility,
  resolveSalaryPaymentMethod,
} from '@modules/salaries/lib/salaryPaymentEligibility';
import { tl } from '@app/i18n/literals';

// NOTE: calculatePlatformSalary and wasFixedSchemeAlreadyCalculated were removed.
// All salary calculation now lives exclusively in the Supabase RPC (preview_salary_for_month).
// Local fallback calculation was removed to ensure single source of truth.

type SavedSalaryRecord = {
  id?: string | null;
  version?: number | null;
  is_approved: boolean;
  net_salary: number;
  base_salary?: number | null;
  allowances?: number | null;
  attendance_deduction?: number | null;
  advance_deduction?: number | null;
  external_deduction?: number | null;
  manual_deduction?: number | null;
  payment_method?: string | null;
  paid_at?: string | null;
  paid_by?: string | null;
  sheet_snapshot?: SalaryRowSnapshot | null;
};

const isRecordObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

const readSavedSnapshot = (value: unknown): Partial<SalaryRowSnapshot> | null =>
  isRecordObject(value) ? (value) : null;

const getFallbackSavedCustomDeductions = (manualDeduction: number): Record<string, number> => {
  if (manualDeduction <= 0) return {};
  return { 'saved___خصم يدوي محفوظ': manualDeduction };
};

export const getSalaryApprovalBlockReason = (row: SalaryRow): string | null => {
  if (row.advanceDataUnavailable) {
    return tl('تعذّر تحميل بيانات أقساط السلف كاملة. أعد تحميل الصفحة قبل الاعتماد أو الصرف.');
  }
  const missingPlatforms = new Set(row.missingCalculationPlatforms ?? []);
  for (const [platformName, metric] of Object.entries(row.platformMetrics ?? {})) {
    if (
      getPrimaryPlatformActivityCount(metric) > 0
      && !metric.calculationMethod
    ) {
      missingPlatforms.add(platformName);
    }
  }
  if (missingPlatforms.size > 0) {
    return tl('لم يُرجع محرك الرواتب نتيجة للمنصات التالية رغم وجود نشاط: {{value}}', { value: [...missingPlatforms].join('، ') });
  }
  return null;
};

export const buildSalaryDraftPatch = (row: SalaryRow): SalaryDraftPatch => ({
  platformOrders: row.platformOrders,
  incentives: row.incentives,
  sickAllowance: row.sickAllowance,
  violations: row.violations,
  customAdditions: row.customAdditions ?? {},
  customDeductions: row.customDeductions,
  transfer: row.transfer,
  advanceDeduction: row.advanceDeduction,
  externalDeduction: row.externalDeduction,
  platformIncome: row.platformIncome,
  // FIX Q5: engineBaseSalary is optional on SalaryRow but SalaryDraftPatch stores it.
  // Coerce undefined → 0 so we never write undefined into the DB JSONB column,
  // which would cause the field to round-trip as null and lose the user's value.
  engineBaseSalary: row.engineBaseSalary ?? 0,
  paymentMethod: row.paymentMethod,
});

export const buildSalaryRowSnapshot = (row: SalaryRow): SalaryRowSnapshot => ({
  bankAccount: row.bankAccount,
  hasIban: row.hasIban,
  paymentMethod: row.paymentMethod,
  platformOrders: row.platformOrders,
  platformSalaries: row.platformSalaries,
  platformMetrics: row.platformMetrics,
  incentives: row.incentives,
  sickAllowance: row.sickAllowance,
  violations: row.violations,
  customAdditions: row.customAdditions ?? {},
  customDeductions: row.customDeductions,
  transfer: row.transfer,
  advanceDeduction: row.advanceDeduction,
  advanceInstallmentIds: [...row.advanceInstallmentIds],
  externalDeduction: row.externalDeduction,
  platformIncome: row.platformIncome,
  engineBaseSalary: row.engineBaseSalary,
});

function arraysMatch(left: unknown[], right: unknown[]): boolean {
  if (left.length !== right.length) return false;
  for (let i = 0; i < left.length; i++) {
    if (!valuesMatch(left[i], right[i])) return false;
  }
  return true;
}

function objectsMatch(left: Record<string, unknown>, right: Record<string, unknown>): boolean {
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  if (leftKeys.length !== rightKeys.length) return false;
  for (const key of leftKeys) {
    if (!Object.hasOwn(right, key)) return false;
    if (!valuesMatch(left[key], right[key])) return false;
  }
  return true;
}

function valuesMatch(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (!left && !right) return true;
  if (Array.isArray(left) && Array.isArray(right)) {
    return arraysMatch(left, right);
  }
  if (isRecordObject(left) && isRecordObject(right)) {
    return objectsMatch(left, right);
  }
  return false;
}

const platformOrdersDiffer = (
  fresh: Record<string, number>,
  snapshotOrders: Record<string, number> | undefined,
): boolean => {
  if (!snapshotOrders) return false;
  const keys = new Set([...Object.keys(fresh), ...Object.keys(snapshotOrders)]);
  for (const key of keys) {
    if ((fresh[key] ?? 0) !== (snapshotOrders[key] ?? 0)) return true;
  }
  return false;
};

const rowDiffersFromDraft = (row: SalaryRow, patch: SalaryDraftPatch) =>
  Object.entries(patch).some(([key, value]) => {
    const rowValue = (row as unknown as Record<string, unknown>)[key];
    return !valuesMatch(rowValue, value);
  });

export const buildSavedMap = (savedRecords: Array<{ employee_id: string } & SavedSalaryRecord> | null | undefined) => {
  const savedMap: Record<string, SavedSalaryRecord> = {};
  savedRecords?.forEach((r) => {
    savedMap[r.employee_id] = {
      id: r.id ?? null,
      version: r.version ?? null,
      is_approved: r.is_approved,
      // FIX #5: Use ?? instead of || to correctly preserve legitimate 0 values.
      // || treats 0 as falsy, which would incorrectly replace a real 0 with 0 anyway
      // but masks future bugs where negative values or strings are involved.
      net_salary: Number(r.net_salary ?? 0),
      base_salary: Number(r.base_salary ?? 0),
      allowances: Number(r.allowances ?? 0),
      attendance_deduction: Number(r.attendance_deduction ?? 0),
      advance_deduction: Number(r.advance_deduction ?? 0),
      external_deduction: Number(r.external_deduction ?? 0),
      manual_deduction: Number(r.manual_deduction ?? 0),
      payment_method: r.payment_method ?? null,
      paid_at: r.paid_at ?? null,
      paid_by: r.paid_by ?? null,
      sheet_snapshot: r.sheet_snapshot ?? null,
    };
  });
  return savedMap;
};

type PreviewMapEntry = {
  base_salary: number;
  advance_deduction: number;
  external_deduction: number;
  total_shift_days: number;
  platform_breakdown: Record<string, PlatformSalaryMetric>;
};

const toWorkType = (value: unknown): WorkType => {
  if (value === 'shift' || value === 'hybrid') return value;
  return 'orders';
};

const normalizePreviewPlatformBreakdown = (value: unknown) => {
  const breakdown: Record<string, PlatformSalaryMetric> = {};
  if (!Array.isArray(value)) return breakdown;

  const typedValue = value as unknown as SalaryPreviewPlatformBreakdown[];
  typedValue.forEach((item) => {
    const appName = safeStr(item.app_name).trim();
    if (!appName) return;

    breakdown[appName] = {
      appName,
      schemeId: item.scheme_id ?? null,
      schemeTotalOrders: item.scheme_total_orders == null ? null : Number(item.scheme_total_orders),
      workType: toWorkType(item.work_type),
      calculationMethod: item.calculation_method ?? null,
      ordersCount: Number(item.orders_count || 0),
      shiftDays: Number(item.shift_days || 0),
      salary: Number(item.earnings || 0),
    };
  });

  return breakdown;
};

export const allocateSalaryByPlatformOrders = (
  totalSalary: number,
  platformOrders: Record<string, number>,
) => {
  const entries = Object.entries(platformOrders).filter(([, orders]) => orders > 0);
  const totalOrders = entries.reduce((sum, [, orders]) => sum + orders, 0);
  const allocation = Object.fromEntries(Object.keys(platformOrders).map((name) => [name, 0]));
  if (entries.length === 0 || totalOrders <= 0) return allocation;

  const totalCents = Math.round(totalSalary * 100);
  let allocatedCents = 0;
  entries.forEach(([name, orders], index) => {
    const cents = index === entries.length - 1
      ? totalCents - allocatedCents
      : Math.floor((totalCents * orders) / totalOrders);
    allocation[name] = cents / 100;
    allocatedCents += cents;
  });
  return allocation;
};

const distributeGroupedSchemeMetrics = (
  metrics: Record<string, PlatformSalaryMetric>,
) => {
  const distributed = { ...metrics };
  const schemePlatforms = new Map<string, string[]>();

  Object.entries(metrics).forEach(([platform, metric]) => {
    if (!metric.schemeId || !metric.schemeTotalOrders) return;
    const platforms = schemePlatforms.get(metric.schemeId) ?? [];
    platforms.push(platform);
    schemePlatforms.set(metric.schemeId, platforms);
  });

  schemePlatforms.forEach((platforms) => {
    if (platforms.length < 2) return;
    const totalSalary = platforms.reduce((sum, platform) => sum + metrics[platform].salary, 0);
    const orders = Object.fromEntries(platforms.map((platform) => [platform, metrics[platform].ordersCount]));
    const allocation = allocateSalaryByPlatformOrders(totalSalary, orders);
    platforms.forEach((platform) => {
      distributed[platform] = { ...metrics[platform], salary: allocation[platform] };
    });
  });

  return distributed;
};

export const buildPreviewMap = (previewData: Array<Record<string, unknown>> | null | undefined) => {
  const previewMap: Record<string, PreviewMapEntry> = {};
  (previewData || []).forEach((row) => {
    const employeeId = safeStr(row.employee_id);
    if (!employeeId) return;
    previewMap[employeeId] = {
      base_salary: Number(row.base_salary || 0),
      advance_deduction: Number(row.advance_deduction || 0),
      external_deduction: Number(row.external_deduction || 0),
      total_shift_days: Number(row.total_shift_days || 0),
      platform_breakdown: normalizePreviewPlatformBreakdown(row.platform_breakdown),
    };
  });
  return previewMap;
};

export const buildAttendanceDaysMap = (
  rows: Array<{ employee_id: string; date?: string; status?: string }> | null | undefined,
) => {
  const attendanceDaysMap: Record<string, number> = {};
  const countedEmployeeDates = new Set<string>();
  rows?.forEach((r) => {
    const employeeId = r.employee_id ? String(r.employee_id) : '';
    if (!employeeId) return;
    if (r.status && r.status !== 'present' && r.status !== 'late') return;
    const employeeDateKey = r.date ? `${employeeId}:${r.date}` : null;
    if (employeeDateKey && countedEmployeeDates.has(employeeDateKey)) return;
    if (employeeDateKey) countedEmployeeDates.add(employeeDateKey);
    attendanceDaysMap[employeeId] = (attendanceDaysMap[employeeId] || 0) + 1;
  });
  return attendanceDaysMap;
};

const buildEmployeeMetricMap = <TRow extends { employee_id: string }>(
  rows: TRow[] | null | undefined,
  getMetric: (row: TRow) => number | string,
) => {
  const metricMap: Record<string, number> = {};
  rows?.forEach((row) => {
    const employeeId = row.employee_id ? String(row.employee_id) : '';
    if (!employeeId) return;
    metricMap[employeeId] = (metricMap[employeeId] || 0) + (Number(getMetric(row)) || 0);
  });
  return metricMap;
};

export const buildFuelCostMap = (rows: Array<{ employee_id: string; fuel_cost: number | string }> | null | undefined) =>
  buildEmployeeMetricMap(rows, (row) => row.fuel_cost);

export const buildKilometersMap = (rows: Array<{ employee_id: string; km_total: number | string }> | null | undefined) => {
  return buildEmployeeMetricMap(rows, (row) => row.km_total);
};

const buildOrdersMap = (rows: OrderWithAppRow[] | null | undefined) => {
  const ordMap: Record<string, Record<string, number>> = {};
  (rows || []).forEach((r) => {
    const employeeId = r.employee_id ? String(r.employee_id) : '';
    if (!employeeId) return;
    // Supabase returns foreign key relationship as object (not array)
    const appName = r.apps?.name;
    if (!appName) return;
    if (!ordMap[employeeId]) ordMap[employeeId] = {};
    ordMap[employeeId][appName] = (ordMap[employeeId][appName] || 0) + r.orders_count;
  });
  return ordMap;
};

type SalaryMonthVisibilityEmployee = {
  id: string;
  job_title?: string | null;
  sponsorship_status?: string | null;
};

const hasMonthlyPlatformPreviewActivity = (
  employeeId: string,
  previewMap: Record<string, PreviewMapEntry>,
) =>
  Object.values(previewMap[employeeId]?.platform_breakdown || {}).some(
    (metric) => (metric.ordersCount || 0) > 0 || (metric.shiftDays || 0) > 0,
  );

export const shouldIncludeEmployeeInSalaryMonth = (
  employee: SalaryMonthVisibilityEmployee,
  ordMap: Record<string, Record<string, number>>,
  attendanceDaysMap: Record<string, number>,
  previewMap: Record<string, PreviewMapEntry>,
  savedEmployeeIds?: ReadonlySet<string>,
) => {
  const hasOrders = Object.values(ordMap[employee.id] || {}).some((count) => count > 0);
  const hasAttendance = (attendanceDaysMap[employee.id] || 0) > 0;
  const hasPreviewActivity = hasMonthlyPlatformPreviewActivity(employee.id, previewMap);
  const hasMonthlyActivity = hasOrders || hasAttendance || hasPreviewActivity;
  // Absconded/terminated: only show if they have ACTUAL activity (not just saved record)
  if (isExcludedSponsorshipStatus(employee.sponsorship_status ?? null)) {
    return hasMonthlyActivity;
  }
  if (hasMonthlyActivity) return true;
  if (savedEmployeeIds?.has(employee.id)) return true;
  return isAdministrativeJobTitle(employee.job_title ?? null);
};

const filterSalaryMonthEmployees = <T extends SalaryMonthVisibilityEmployee>(
  employees: readonly T[],
  ordMap: Record<string, Record<string, number>>,
  attendanceDaysMap: Record<string, number>,
  previewMap: Record<string, PreviewMapEntry>,
  savedEmployeeIds?: ReadonlySet<string>,
) =>
  employees.filter((employee) =>
    shouldIncludeEmployeeInSalaryMonth(
      employee,
      ordMap,
      attendanceDaysMap,
      previewMap,
      savedEmployeeIds,
    ),
  );

const resolveRowStatus = (
  saved: { is_approved: boolean; net_salary: number; paid_at?: string | null } | undefined,
): SalaryRow['status'] => {
  if (!saved?.is_approved) return 'pending';
  return saved.paid_at ? 'paid' : 'approved';
};

const buildEmpPlatformSchemeMap = (
  employeeIds: string[],
  platformNames: string[],
  appSchemeMap: Record<string, SchemeData | null>
) => {
  const out: Record<string, Record<string, SchemeData | null>> = {};
  for (const employeeId of employeeIds) {
    out[employeeId] = {};
    for (const platformName of platformNames) {
      out[employeeId][platformName] = appSchemeMap[platformName] ?? null;
    }
  }
  return out;
};

const buildAdvanceInstallmentMaps = async (
  selectedMonth: string,
  allAdvances: Array<{ id: string; employee_id: string }> | null | undefined
) => {
  const advInstIds: Record<string, string[]> = {};
  const deductedInstIds: Record<string, string[]> = {};
  const advRemainingMap: Record<string, number> = {};
  if (!allAdvances || allAdvances.length === 0) {
    return { advInstIds, deductedInstIds, advRemainingMap };
  }

  const advanceIds = allAdvances.map((a) => a.id);
  const advIdToEmpMap: Record<string, string> = {};
  for (const advance of allAdvances) advIdToEmpMap[advance.id] = advance.employee_id;

  // These datasets form one financial input. A partial result must reject so
  // callers can block approval instead of silently treating missing debt as zero.
  const [advInstData, allPendingInsts] = await Promise.all([
    salaryDataService.getMonthInstallmentsForAdvances(selectedMonth, advanceIds),
    salaryDataService.getPendingInstallmentsForAdvances(advanceIds),
  ]);

  allPendingInsts?.forEach((inst) => {
    const empId = advIdToEmpMap[inst.advance_id];
    if (!empId) return;
    advRemainingMap[empId] = (advRemainingMap[empId] || 0) + Number(inst.amount);
  });

  advInstData?.forEach((inst) => {
    const empId = advIdToEmpMap[inst.advance_id];
    if (!empId) return;
    if (inst.status === 'pending' || inst.status === 'deferred') {
      if (!advInstIds[empId]) advInstIds[empId] = [];
      advInstIds[empId].push(inst.id);
      return;
    }
    if (inst.status === 'deducted') {
      if (!deductedInstIds[empId]) deductedInstIds[empId] = [];
      deductedInstIds[empId].push(inst.id);
    }
  });

  return { advInstIds, deductedInstIds, advRemainingMap };
};

const resolvePlatformPreviewMetric = ({
  previewMetric,
}: {
  previewMetric?: PlatformSalaryMetric | null;
}): PlatformSalaryMetric | null => {
  return previewMetric ?? null;
};

function buildEmployeeSalaryRow(params: {
  emp: Record<string, unknown>;
  selectedMonth: string;
  platformNames: string[];
  appWorkTypeMap: Record<string, WorkType>;
  empOrders: Record<string, number>;
  attendanceDays: number;
  saved: SavedSalaryRecord | undefined;
  preview: PreviewMapEntry;
  pendingInstallmentIds: string[];
  advRemaining: number;
  fuelCost: number;
  kilometers: number;
  advanceDataUnavailable: boolean;
}): SalaryRow {
  const {
    emp, selectedMonth, platformNames, appWorkTypeMap, empOrders,
    attendanceDays, saved, preview, pendingInstallmentIds,
    advRemaining, fuelCost, kilometers
  } = params;
  const employeeId = String(emp.id);
  const missingCalculationPlatforms: string[] = [];

  const platformOrders: Record<string, number> = {};
  const platformSalaries: Record<string, number> = {};
  const platformMetrics: Record<string, PlatformSalaryMetric> = {};
  const previewMetrics = distributeGroupedSchemeMetrics(preview?.platform_breakdown ?? {});
  for (const platformName of platformNames) {
    const previewMetric = resolvePlatformPreviewMetric({
      previewMetric: previewMetrics[platformName],
    });
    if (previewMetric) {
      platformMetrics[platformName] = previewMetric;
      platformOrders[platformName] = getPrimaryPlatformActivityCount(previewMetric);
      // FIX #4: Store the raw float — do NOT round per-platform here.
      // Rounding at cell level causes banker's-rounding drift: sum of rounded values
      // may differ from the server's total. Round only in the display formatter.
      platformSalaries[platformName] = previewMetric.salary;
      continue;
    }

    const orders = empOrders[platformName] || 0;
    if (orders > 0) {
      missingCalculationPlatforms.push(platformName);
    }
    const fallbackMetric: PlatformSalaryMetric = {
      appName: platformName,
      workType: appWorkTypeMap[platformName] || 'orders',
      calculationMethod: null,
      ordersCount: orders,
      shiftDays: 0,
      salary: 0,
    };

    platformMetrics[platformName] = fallbackMetric;
    platformOrders[platformName] = getPrimaryPlatformActivityCount(fallbackMetric);
    platformSalaries[platformName] = 0;
  }

  const savedSnapshot = readSavedSnapshot(saved?.sheet_snapshot);
  const status = resolveRowStatus(saved);
  // Once a salary is approved, its sheet_snapshot is shown instead of the fresh
  // preview (see mergedRow below) so manual edits survive reloads. If new orders
  // land afterward, the approved sheet would otherwise look "correct" forever.
  // Flag the mismatch instead of silently overwriting an already-approved number —
  // a paid salary is a closed historical record, so it's excluded from the check.
  // Second staleness signal: the stored net no longer matches what the approved
  // snapshot implies. That is the fingerprint of the salary engine having
  // overwritten an approved row — its ON CONFLICT DO UPDATE has no
  // `WHERE is_approved = false` guard, so re-running "calculate month" rewrites
  // net_salary, wipes manual and attendance deductions, and recomputes without
  // allowances, while leaving is_approved/approved_by/approved_at untouched.
  // Comparing orders alone cannot see it: the amounts change while the order
  // counts stay identical. Tolerance is one halala.
  const snapshotNet = savedSnapshot ? netSalaryFromSnapshot(savedSnapshot) : null;
  const savedNet = saved ? Number(saved.net_salary ?? 0) : null;
  const snapshotAmountDiffers =
    snapshotNet !== null && savedNet !== null && Math.abs(savedNet - snapshotNet) > 0.01;

  const snapshotStale =
    !!saved?.is_approved &&
    status !== 'paid' &&
    !!savedSnapshot &&
    (platformOrdersDiffer(platformOrders, savedSnapshot.platformOrders) || snapshotAmountDiffers);
  const rawIban = safeStr((emp).iban || (emp).bank_account_number).trim();
  const hasIban = rawIban.length > 0;
  const rawCity = (emp.city as string | null | undefined) ?? null;
  const cityKey: 'makkah' | 'jeddah' | null = rawCity === 'makkah' || rawCity === 'jeddah' ? rawCity : null;
  const preferredLanguage = (emp.preferred_language as SlipLanguage | null | undefined) ?? 'ar';
  const phone = (emp.phone as string | null | undefined) ?? null;
  const workDays = attendanceDays;
  const paymentEligibility = getSalaryPaymentEligibility(
    safeStr(emp.residency_expiry) || null,
    selectedMonth,
  );
  const paymentMethod = resolveSalaryPaymentMethod({
    eligibility: paymentEligibility,
    selectedMethod: saved?.payment_method,
    hasIban,
  });

  const baseRow: SalaryRow = {
    id: `${employeeId}-${selectedMonth}`,
    dbId: saved?.id ?? null,
    dbVersion: saved?.version ?? null,
    snapshotStale,
    missingCalculationPlatforms,
    advanceDataUnavailable: params.advanceDataUnavailable,
    employeeId,
    // FIX #1: Use safeStr() instead of String() to guard against Supabase JOIN
    // returning an object (e.g. { id, name }) instead of a plain string.
    // String(object) → "[object Object]" which corrupts salary slips.
    employeeName: safeStr(emp.name),
    jobTitle: safeStr(emp.job_title, 'مندوب توصيل'),
    nationalId: safeStr(emp.national_id, '•'),
    city: toCityArabicLabel(rawCity),
    cityKey,
    bankAccount: rawIban ? rawIban.slice(-6) : '',
    hasIban,
    paymentMethod,
    paymentEligibility,
    registeredApps: platformNames.filter((platformName) => hasPlatformActivity(platformMetrics[platformName])),
    platformOrders,
    platformSalaries,
    platformMetrics,
    incentives: Number(saved?.allowances || 0),
    sickAllowance: 0,
    // Preserve legacy approved records that used this field for an auditable
    // fine total. New approvals always write zero and move fine totals into the
    // external-deduction component instead.
    violations: Number(saved?.attendance_deduction || 0),
    customAdditions: {},
    customDeductions: getFallbackSavedCustomDeductions(Number(saved?.manual_deduction || 0)),
    transfer: 0,
    advanceDeduction: Number(saved?.advance_deduction ?? preview.advance_deduction ?? 0),
    advanceInstallmentIds: pendingInstallmentIds,
    advanceRemaining: advRemaining,
    externalDeduction: Number(saved?.external_deduction ?? preview.external_deduction ?? 0),
    status,
    preferredLanguage,
    phone,
    workDays,
    fuelCost,
    kilometers,
    platformIncome: 0,
    // Kept only as the manual base salary for employees with no platform
    // activity (administrative staff). It is NEVER preferred over the scheme
    // engine's platform breakdown — see getDisplayedBaseSalary().
    engineBaseSalary: Number(emp.base_salary ?? saved?.base_salary ?? preview.base_salary ?? 0),
  };

  const mergedRow = savedSnapshot
    ? {
        ...baseRow,
        ...savedSnapshot,
        paymentMethod: resolveSalaryPaymentMethod({
          eligibility: paymentEligibility,
          selectedMethod: savedSnapshot.paymentMethod,
          hasIban,
        }),
        paymentEligibility,
        status,
        preferredLanguage,
        phone,
        city: toCityArabicLabel(rawCity),
        cityKey,
        advanceRemaining: advRemaining,
        workDays,
        fuelCost,
        kilometers,
      }
    : baseRow;

  mergedRow.registeredApps = platformNames.filter((platformName) =>
    hasPlatformActivity(mergedRow.platformMetrics[platformName]),
  );

  return mergedRow;
}

export const buildSalaryRows = ({
  employees,
  selectedMonth,
  platformNames,
  appNameToId: _appNameToId,
  appWorkTypeMap,
  rulesMap: _rulesMap,
  appSchemeMap: _appSchemeMap,
  ordMap,
  attendanceDaysMap,
  savedMap,
  previewMap,
  advInstIds,
  deductedInstIds: _deductedInstIds,
  advRemainingMap,
  fuelCostMap,
  kilometersMap = {},
  advanceDataUnavailable = false,
}: {
  employees: Array<Record<string, unknown>>;
  selectedMonth: string;
  platformNames: string[];
  appNameToId: Record<string, string>;
  appWorkTypeMap: Record<string, WorkType>;
  rulesMap: Record<string, PricingRule[]>;
  appSchemeMap: Record<string, SchemeData | null>;
  ordMap: Record<string, Record<string, number>>;
  attendanceDaysMap: Record<string, number>;
  savedMap: Record<string, SavedSalaryRecord>;
  previewMap: Record<string, PreviewMapEntry>;
  advInstIds: Record<string, string[]>;
  deductedInstIds: Record<string, string[]>;
  advRemainingMap: Record<string, number>;
  fuelCostMap: Record<string, number>;
  kilometersMap?: Record<string, number>;
  advanceDataUnavailable?: boolean;
}) => {
  const newRows: SalaryRow[] = [];
  for (const emp of employees) {
    const employeeId = String(emp.id);
    const empOrders = ordMap[employeeId] || {};
    const attendanceDays = attendanceDaysMap[employeeId] || 0;
    const preview = previewMap[employeeId] ?? {
      base_salary: 0,
      advance_deduction: 0,
      external_deduction: 0,
      total_shift_days: 0,
      platform_breakdown: {},
    };

    newRows.push(
      buildEmployeeSalaryRow({
        emp,
        selectedMonth,
        platformNames,
        appWorkTypeMap,
        empOrders,
        attendanceDays,
        saved: savedMap[employeeId],
        preview,
        pendingInstallmentIds: advInstIds[employeeId] || [],
        advRemaining: advRemainingMap[employeeId] || 0,
        fuelCost: fuelCostMap[employeeId] || 0,
        kilometers: kilometersMap[employeeId] || 0,
        advanceDataUnavailable,
      })
    );
  }

  return newRows;
};

const readLocalSalaryDraftMap = (storageKey?: string): Record<string, SalaryDraftPatch> => {
  if (!storageKey || typeof sessionStorage === 'undefined') return {};
  try {
    const raw = sessionStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || parsed === null) return {};
    const typedParsed = parsed as Record<string, unknown>;
    const result: Record<string, SalaryDraftPatch> = {};
    for (const [key, value] of Object.entries(typedParsed)) {
      if (isRecordObject(value)) {
        result[key] = value;
      }
    }
    return result;
  } catch (e) {
    logError('[Salaries] Failed to read drafts from sessionStorage', e, { level: 'warn' });
    return {};
  }
};

const hydrateRowsWithDraft = (
  rows: SalaryRow[],
  storageKey?: string,
  serverDraftMap: Record<string, SalaryDraftPatch> | null = null,
) => {
  const localDraftMap = readLocalSalaryDraftMap(storageKey);
  const applyDraftPatch = (row: SalaryRow, patch?: SalaryDraftPatch) => {
    if (!patch) return row;
    const normalizedPatch = {
      ...buildSalaryDraftPatch(row),
      ...patch,
    };
    if (!rowDiffersFromDraft(row, normalizedPatch)) {
      return row;
    }
    return { ...row, ...normalizedPatch, isDirty: true };
  };

  return rows.map((row) => applyDraftPatch(row, serverDraftMap?.[row.id] ?? localDraftMap[row.id]));
};

const buildAppMaps = (appsWithScheme: AppWithSchemeRow[] | null | undefined) => {
  const appSchemeMap: Record<string, SchemeData | null> = {};
  const appNameToId: Record<string, string> = {};
  const appWorkTypeMap: Record<string, WorkType> = {};
  (appsWithScheme || []).forEach((app) => {
    appSchemeMap[app.name] = app.salary_schemes ?? null;
    appNameToId[app.name] = app.id;
    appWorkTypeMap[app.name] = toWorkType(app.work_type);
  });
  return { appSchemeMap, appNameToId, appWorkTypeMap };
};

/**
 * Fetches pricing rules for all apps in a single DB query.
 * Previously made N separate queries (one per app) — now one bulk query.
 */
export const fetchPricingRulesMap = async (appNameToId: Record<string, string>) => {
  const appIds = Object.values(appNameToId);
  if (appIds.length === 0) return {};
  // Single query instead of Promise.all with N individual calls
  return await salaryService.getPricingRulesForApps(appIds);
};

export const getManualDeductionTotal = (row: Pick<SalaryRow, 'customDeductions'>) =>
  Object.values(row.customDeductions || {}).reduce((sum, value) => sum + value, 0);

export const getCustomAdditionTotal = (row: Pick<SalaryRow, 'customAdditions'>) =>
  Object.values(row.customAdditions || {}).reduce((sum, value) => sum + value, 0);

export const getTotalAdditions = (
  row: Pick<SalaryRow, 'incentives' | 'sickAllowance' | 'customAdditions'>,
) => row.incentives + row.sickAllowance + getCustomAdditionTotal(row);

export const getTotalDeductions = (
  row: Pick<SalaryRow, 'advanceDeduction' | 'externalDeduction' | 'violations' | 'customDeductions'>,
) =>
  row.advanceDeduction + row.externalDeduction + row.violations + getManualDeductionTotal(row);

export type CanonicalPayrollInput = Pick<SalaryRow, 'platformSalaries'>
  & Partial<Pick<SalaryRow,
  'platformMetrics' | 'customDeductions'
  | 'engineBaseSalary'
  | 'incentives'
  | 'sickAllowance'
  | 'customAdditions'
  | 'advanceDeduction'
  | 'externalDeduction'
  | 'violations'
>>;

export type CanonicalPayrollTotals = {
  grossSalary: number;
  totalAdditions: number;
  totalDeductions: number;
  netSalary: number;
};

/**
 * The one frontend payroll arithmetic boundary shared by the table, approval,
 * snapshots, and salary-slip consumers. The zero floor is established by the
 * approval validator and effective salary RPCs in the database baseline.
 */
export const calculateCanonicalPayrollTotals = (
  input: CanonicalPayrollInput,
): CanonicalPayrollTotals => {
  const grossSalary = getDisplayedBaseSalary(input);
  const totalAdditions = getTotalAdditions({
    incentives: input.incentives ?? 0,
    sickAllowance: input.sickAllowance ?? 0,
    customAdditions: input.customAdditions ?? {},
  });
  const totalDeductions = getTotalDeductions({
    advanceDeduction: input.advanceDeduction ?? 0,
    externalDeduction: input.externalDeduction ?? 0,
    violations: input.violations ?? 0,
    customDeductions: input.customDeductions ?? {},
  });

  return {
    grossSalary,
    totalAdditions,
    totalDeductions,
    netSalary: Math.max(grossSalary + totalAdditions - totalDeductions, 0),
  };
};

/** The one rule for what is still owed after the amount already transferred. */
export const remainingAfterTransfer = (net: number, transfer: number): number => net - transfer;

export const buildSalaryApprovalRecord = ({
  row,
  monthYear,
  expectedVersion,
  advanceDeduction = row.advanceDeduction,
  externalDeduction = row.externalDeduction,
}: {
  row: SalaryRow;
  monthYear: string;
  expectedVersion: number | null;
  advanceDeduction?: number;
  externalDeduction?: number;
}): SalaryApprovalRecord => {
  const approvalRow = { ...row, advanceDeduction, externalDeduction };
  const totals = calculateCanonicalPayrollTotals(approvalRow);

  return {
    employee_id: row.employeeId,
    month_year: monthYear,
    base_salary: totals.grossSalary,
    allowances: totals.totalAdditions,
    attendance_deduction: 0,
    advance_deduction: advanceDeduction,
    external_deduction: externalDeduction + row.violations,
    manual_deduction: getManualDeductionTotal(row),
    net_salary: totals.netSalary,
    payment_method: row.paymentMethod,
    sheet_snapshot: buildSalaryRowSnapshot(approvalRow),
    expected_version: expectedVersion,
  };
};

/**
 * Net salary implied by an approved sheet snapshot.
 *
 * `sheet_snapshot` records the components as they stood at the moment of
 * approval, so recomputing from it reproduces the number that was actually
 * approved — independently of whatever `salary_records.net_salary` holds now.
 * Mirrors computeSalaryRow() in useSalaryTable so both read the same way.
 */
export const netSalaryFromSnapshot = (
  snapshot: Partial<SalaryRowSnapshot>,
): number | null => {
  const platformSalaries = snapshot.platformSalaries;
  if (!platformSalaries) return null;

  return calculateCanonicalPayrollTotals({
    platformSalaries,
    platformMetrics: snapshot.platformMetrics,
    engineBaseSalary: snapshot.engineBaseSalary,
    incentives: snapshot.incentives,
    sickAllowance: snapshot.sickAllowance,
    customAdditions: snapshot.customAdditions,
    advanceDeduction: snapshot.advanceDeduction,
    externalDeduction: snapshot.externalDeduction,
    violations: snapshot.violations,
    customDeductions: snapshot.customDeductions ?? {},
  }).netSalary;
};

export const buildPlatformSetupWarnings = ({
  apps,
  rulesMap,
  rows,
}: {
  apps: AppWithSchemeRow[];
  rulesMap: Record<string, PricingRule[]>;
  rows: SalaryRow[];
}) => {
  const relevantAppNames = new Set(
    rows.flatMap((row) => row.registeredApps)
  );

  if (relevantAppNames.size === 0) {
    return {
      appsWithoutPricingRules: [],
      appsWithoutScheme: [],
    };
  }

  const relevantApps = apps.filter((app) => relevantAppNames.has(app.name));

  return {
    appsWithoutPricingRules: relevantApps
      .filter((app) => {
        // Only hybrid needs pricing rules; shift uses salary_schemes.monthly_amount directly
        if (app.work_type !== 'hybrid') return false;
        return !rulesMap[app.id] || rulesMap[app.id].length === 0;
      })
      .map((app) => app.name),
    appsWithoutScheme: relevantApps
      .filter((app) => {
        // All platform types need a scheme (orders for tiers, shift for monthly_amount)
        if (app.scheme_id) return false;
        return !app.salary_schemes?.id;
      })
      .map((app) => app.name),
  };
};

/** Installment failures block approval; unavailable server drafts fall back to local drafts. */
export async function loadSalaryPreparationData(
  monthlyContext: SalaryBaseContextData['monthlyContext'], selectedMonth: string,
) {
  const { allAdvances, appsWithSchemeRes } = monthlyContext;

  // The three sources are independent, so they load in one parallel wave.
  // Failure semantics per source are unchanged: installments and drafts degrade
  // (logged), a pricing-rules failure rejects the whole preparation.
  const loadAdvances = async () => {
    try {
      const advResult = await buildAdvanceInstallmentMaps(
        selectedMonth,
        (allAdvances as Array<{ id: string; employee_id: string }> | null | undefined) || []
      );
      return {
        advInstIds: advResult.advInstIds,
        deductedInstIds: advResult.deductedInstIds,
        advRemainingMap: advResult.advRemainingMap,
        advanceDataUnavailable: false,
      };
    } catch (e) {
      logError('[Salaries] Failed to load advance installments — salary approval is blocked', e);
      return {
        advInstIds: {} as Record<string, string[]>,
        deductedInstIds: {} as Record<string, string[]>,
        advRemainingMap: {} as Record<string, number>,
        advanceDataUnavailable: true,
      };
    }
  };

  const loadServerDrafts = async (): Promise<Record<string, SalaryDraftPatch> | null> => {
    try {
      return await salaryDraftService.getDraftsForMonth(selectedMonth);
    } catch (error) {
      logError('[Salaries] Failed to load drafts from server', error, { level: 'warn' });
      return null;
    }
  };

  const { appNameToId } = buildAppMaps((appsWithSchemeRes as AppWithSchemeRow[] | null) ?? []);
  const [advances, rulesMap, serverDraftMap] = await Promise.all([
    loadAdvances(),
    fetchPricingRulesMap(appNameToId),
    loadServerDrafts(),
  ]);
  const { advInstIds, deductedInstIds, advRemainingMap, advanceDataUnavailable } = advances;
  return { advInstIds, deductedInstIds, advRemainingMap, advanceDataUnavailable, rulesMap, serverDraftMap };
}

export async function prepareSalaryState({
  salaryBaseContext,
  selectedMonth,
  activeEmployeeIdsInMonth,
  salariesDraftKey: _salariesDraftKey,
  preparationData,
}: {
  salaryBaseContext: SalaryBaseContextData;
  selectedMonth: string;
  activeEmployeeIdsInMonth: ReadonlySet<string> | undefined;
  salariesDraftKey?: string;
  preparationData?: Awaited<ReturnType<typeof loadSalaryPreparationData>>;
}): Promise<PreparedSalaryState> {
  const { monthlyContext, previewData } = salaryBaseContext;
  const { employees: empRows, extRes, orders, appsWithSchemeRes, attendanceRows, fuelRes, savedRecords } = monthlyContext;
  const savedMap = buildSavedMap(
    savedRecords as Array<{ employee_id: string } & SavedSalaryRecord> | null | undefined,
  );
  const previewMap = buildPreviewMap((previewData || []) as Array<Record<string, unknown>>);
  const { advInstIds, deductedInstIds, advRemainingMap, advanceDataUnavailable, rulesMap, serverDraftMap } =
    preparationData ?? await loadSalaryPreparationData(monthlyContext, selectedMonth);

  const monthStartIso = `${selectedMonth}-01`;
  const attendanceDaysMap = buildAttendanceDaysMap(attendanceRows as Array<{
    employee_id: string;
    date?: string;
    status?: string;
  }> | null | undefined);
  const consumptionRows = fuelRes as Array<{
    employee_id: string;
    fuel_cost: number | string;
    km_total: number | string;
  }> | null | undefined;
  const fuelCostMap = buildFuelCostMap(consumptionRows);
  const kilometersMap = buildKilometersMap(consumptionRows);
  const ordMap = buildOrdersMap(orders as OrderWithAppRow[] | null);
  const savedEmployeeIds = new Set(Object.keys(savedMap));
  const visibleEmployees = filterRetainedEmployeesForSalaryMonth(
    (empRows || []) as {
      id: string;
      status?: string | null;
      job_title?: string | null;
      sponsorship_status?: string | null;
      probation_end_date?: string | null;
    }[],
    monthStartIso,
    activeEmployeeIdsInMonth,
  );
  const employees = filterSalaryMonthEmployees(
    visibleEmployees,
    ordMap,
    attendanceDaysMap,
    previewMap,
    savedEmployeeIds,
  );
  const appsFromApi = (appsWithSchemeRes as AppWithSchemeRow[] | null) || [];
  const { appSchemeMap, appNameToId, appWorkTypeMap } = buildAppMaps(appsFromApi);
  const platformNames = appsFromApi.map((a) => a.name);
  const builtEmpPlatformScheme = buildEmpPlatformSchemeMap(employees.map((emp) => emp.id), platformNames, appSchemeMap);
  const newRows = buildSalaryRows({
    employees: employees,
    selectedMonth,
    platformNames,
    appNameToId,
    appWorkTypeMap,
    rulesMap,
    appSchemeMap,
    ordMap,
    attendanceDaysMap,
    savedMap,
    previewMap,
    advInstIds,
    deductedInstIds,
    advRemainingMap,
    fuelCostMap,
    kilometersMap,
    advanceDataUnavailable,
  });
  const deductionRows = (extRes || []) as Array<{ employee_id: string; amount: number | string; type: string; payroll_note?: string | null }>;
  const violationAmountMap: Record<string, number> = {};
  const violationNotesMap: Record<string, string[]> = {};
  const otherDeductionMap: Record<string, number> = {};
  for (const deduction of deductionRows) {
    const amount = Number(deduction.amount) || 0;
    if (deduction.type === 'fine') {
      violationAmountMap[deduction.employee_id] = (violationAmountMap[deduction.employee_id] || 0) + amount;
      const note = deduction.payroll_note?.trim();
      if (note) (violationNotesMap[deduction.employee_id] ||= []).push(note);
    } else {
      otherDeductionMap[deduction.employee_id] = (otherDeductionMap[deduction.employee_id] || 0) + amount;
    }
  }
  const rowsWithViolations = newRows.map((row) => row.status === 'approved' || row.status === 'paid' ? row : ({
    ...row,
    violations: violationAmountMap[row.employeeId] || 0,
    violationNotes: violationNotesMap[row.employeeId] || [],
    externalDeduction: otherDeductionMap[row.employeeId] || 0,
  }));
  const hydratedRows = hydrateRowsWithDraft(rowsWithViolations, _salariesDraftKey, serverDraftMap);
  const { appsWithoutPricingRules, appsWithoutScheme } = buildPlatformSetupWarnings({
    apps: appsFromApi,
    rulesMap,
    rows: hydratedRows,
  });

  return {
    appNameToId,
    rulesMap,
    appsWithoutPricingRules,
    appsWithoutScheme,
    builtEmpPlatformScheme,
    hydratedRows,
  };
}
