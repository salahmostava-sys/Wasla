import i18n from '@app/i18n';
import type { Alert } from '@shared/lib/alertsBuilder';
import type { AlertWorkflowTarget } from '@services/alertsService';
import { formatCurrency } from '@shared/lib/formatters';

/**
 * ── الترجمة في هذا الملف ───────────────────────────────────────────────────
 * الخرائط تحمل مفاتيح i18n لا نصوصاً، والدوال تترجم عبر نسخة i18n المفردة لا عبر `t`
 * الممرَّرة: نصف مستهلكيها ليس JSX — الطباعة والتصدير ونسخ الملخص معالِجات أحداث تُنتج
 * نصاً خارج الرسم. والمكوّنات التي تعرض هذه التسميات تستدعي `useTranslation()` لنصوصها
 * الخاصة، فهي مشتركة في تغيّر اللغة وتُعاد رسمها فتُقرأ التسميات باللغة الجديدة.
 */
const translate = (key: string, options?: Record<string, unknown>): string => i18n.t(key, options ?? {});

export const alertTypeKeys: Record<string, string> = {
  residency: 'alertTypeResidency',
  insurance: 'alertTypeInsurance',
  authorization: 'alertTypeAuthorization',
  probation: 'alertTypeProbation',
  health_insurance: 'alertTypeHealthInsurance',
  driving_license: 'alertTypeDrivingLicense',
  platform_account: 'alertTypePlatformAccount',
  employee_absconded: 'alertTypeEmployeeAbsconded',
  vehicle_rental: 'alertTypeVehicleRental',
  leave_return_due: 'alertTypeLeaveReturnDue',
  leave_return_overdue: 'alertTypeLeaveReturnOverdue',
  exit_reentry_visa: 'alertTypeExitReentryVisa',
};

export const getAlertTypeLabel = (type: string): string => {
  const key = alertTypeKeys[type];
  return key ? translate(key) : type;
};

export const workflowKeys = {
  open: 'openStatus',
  in_progress: 'inProgressStatus',
  snoozed: 'alertWorkflowSnoozed',
  resolved: 'alertWorkflowResolved',
} as const;

export type AlertWorkflowStatusKey = keyof typeof workflowKeys;

export const getWorkflowLabel = (status: AlertWorkflowStatusKey): string => translate(workflowKeys[status]);

const severityKeys: Record<string, string> = {
  urgent: 'alertSeverityUrgent',
  warning: 'alertSeverityWarning',
  info: 'alertSeverityInfo',
};

/** مصدر واحد للتسميات — تستخدمها البطاقة والشاشة والتصدير والطباعة. */
export const getSeverityLabel = (severity: string): string => {
  const key = severityKeys[severity];
  return key ? translate(key) : severity;
};

/**
 * ألوان عمود الأولوية في تقرير الطباعة. قيم صريحة لا `hsl(var(--x))`: الطباعة تجري في iframe
 * لا يرث ورقة أنماط التطبيق، فالمتغيّر غير المعرّف يُلغي الإعلان ويُطبع العمود بلون النص العادي.
 */
export const severityPrintColors: Record<string, string> = {
  // DESIGN.md §2 role text shades (error / warning), not ad-hoc reds and ambers.
  urgent: '#dc2626',
  warning: '#7a4900',
  info: '#1e40af',
};

export const getSeverityPrintColor = (severity: string): string =>
  severityPrintColors[severity] ?? severityPrintColors.info;

export const ALERT_TYPE_FILTERS = [
  'all',
  'expired_residency_cost',
  'missing_residency_cost',
  'residency',
  'health_insurance',
  'driving_license',
  'probation',
  'insurance',
  'authorization',
  'vehicle_rental',
  'platform_account',
  'employee_absconded',
  'leave_return_overdue',
  'leave_return_due',
  'exit_reentry_visa',
] as const;

const ALERT_SEVERITY_FILTERS = ['all', 'urgent', 'warning', 'info'] as const;
const ALERT_WORKFLOW_FILTERS = ['all', 'open', 'in_progress', 'snoozed'] as const;
const ALERT_ATTENTION_FILTERS = ['all', 'overdue', 'due_7_days', 'unassigned'] as const;
const ALERT_SEVERITY_ORDER: Record<string, number> = { urgent: 0, warning: 1, info: 2 };

export type AlertTypeFilter = (typeof ALERT_TYPE_FILTERS)[number];
export type AlertSeverityFilter = (typeof ALERT_SEVERITY_FILTERS)[number];
export type AlertWorkflowFilter = (typeof ALERT_WORKFLOW_FILTERS)[number];
export type AlertAttentionFilter = (typeof ALERT_ATTENTION_FILTERS)[number];

export type AlertFilters = {
  type: AlertTypeFilter;
  severity: AlertSeverityFilter;
  workflow: AlertWorkflowFilter;
  attention: AlertAttentionFilter;
  commercialRecord: string;
  search: string;
  /** تاريخ استحقاق ISO (yyyy-MM-dd) لإظهار التنبيهات المستحقة ضمن هذا النطاق التقويمي فقط — فارغ يعني بلا حد. */
  dueDateFrom: string;
  dueDateTo: string;
};

export type AlertStats = {
  activeCount: number;
  overdueCount: number;
  dueWithinWeekCount: number;
  unassignedCount: number;
  expiredResidencyCost: number;
  expiredResidencyMissingCostCount: number;
};

const isFilterOption = <T extends string>(options: readonly T[]) =>
  (value: unknown): value is T => typeof value === 'string' && options.includes(value as T);

export const isAlertTypeFilter = isFilterOption(ALERT_TYPE_FILTERS);
export const isAlertSeverityFilter = isFilterOption(ALERT_SEVERITY_FILTERS);
export const isAlertWorkflowFilter = isFilterOption(ALERT_WORKFLOW_FILTERS);
export const isAlertAttentionFilter = isFilterOption(ALERT_ATTENTION_FILTERS);

export const getAlertTypeFilterLabel = (type: string): string => {
  if (type === 'all') return translate('alertTypeFilterAll');
  if (type === 'expired_residency_cost') return translate('alertTypeFilterExpiredResidencyCost');
  if (type === 'missing_residency_cost') return translate('alertTypeFilterMissingResidencyCost');
  return getAlertTypeLabel(type);
};

export const getWorkflowStatus = (alert: Alert): AlertWorkflowStatusKey => {
  if (alert.resolved) return 'resolved';
  return alert.workflowStatus ?? 'open';
};

export const getWorkflowTarget = (alert: Alert): AlertWorkflowTarget => ({
  persistedId: alert.persistedId,
  sourceKey: alert.sourceKey ?? alert.id,
  type: alert.type,
  entityId: alert.entityId,
  entityType: alert.entityType,
  message: alert.entityName,
  dueDate: alert.dueDate,
});

export const getAlertCost = (alert: Alert): number | null =>
  alert.residencyRenewalCost ?? alert.estimatedCost ?? null;

export const formatAlertCost = (cost: number): string => formatCurrency(cost, translate('alertsCurrencySymbol'));

/**
 * تسمية مدة التجديد وقت الرسم. العربية تفرّق المثنى، فالسنوات ثلاث صيغ لا واحدة بـ {{count}}.
 */
export const getRenewalDurationLabel = (
  unit: "month" | "year" | null | undefined,
  count: number | null | undefined,
): string | null => {
  if (!unit || count === null || count === undefined) return null;
  if (unit === "month") return translate("alertBuilderMonths", { count });
  if (count === 1) return translate("alertBuilderYearsOne");
  if (count === 2) return translate("alertBuilderYearsTwo");
  return translate("alertBuilderYearsMany", { count });
};

export const getAlertDueLabel = (daysLeft: number): string => {
  if (daysLeft < 0) return translate('alertDueOverdue', { count: Math.abs(daysLeft) });
  if (daysLeft === 0) return translate('alertDueToday');
  if (daysLeft === 1) return translate('alertDueOneDay');
  return translate('alertDueDays', { count: daysLeft });
};

/** Dates across the app read YYYY-MM-DD (dashboard, employees, leaves, vehicles); alerts follow suit. */
export const formatAlertDate = (dateValue: string): string => {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateValue);
  return match ? `${match[1]}-${match[2]}-${match[3]}` : dateValue;
};

/**
 * يبحث في تسمية النوع بالعربية والإنجليزية معاً بصرف النظر عن لغة الواجهة — «residency» و«إقامة»
 * يجدان نفس التنبيه، ولا يصير البحث المحفوظ عاجزاً بمجرّد تبديل اللغة.
 */
const alertTypeSearchTerms = (type: string): string[] => {
  const key = alertTypeKeys[type];
  if (!key) return [type];
  return [i18n.t(key, { lng: 'ar' }), i18n.t(key, { lng: 'en' })];
};

const matchesAlertSearch = (alert: Alert, search: string): boolean => {
  const query = search.trim().toLocaleLowerCase();
  if (!query) return true;
  return [
    alert.entityName,
    alert.description,
    alert.commercialRecordName,
    alert.dueDate,
    ...alertTypeSearchTerms(alert.type),
  ].some((value) => value?.toLocaleLowerCase().includes(query));
};

export const compareAlerts = (a: Alert, b: Alert): number => {
  const severityDifference = (ALERT_SEVERITY_ORDER[a.severity] ?? 3)
    - (ALERT_SEVERITY_ORDER[b.severity] ?? 3);
  return severityDifference || a.daysLeft - b.daysLeft || a.entityName.localeCompare(b.entityName, 'ar');
};

export const canOpenAlertEntity = (alert: Alert): boolean =>
  Boolean(alert.entityId && (alert.entityType === 'employee' || alert.entityType === 'vehicle'));

export const workflowSummaryLine = (alert: Alert): string => {
  const cost = getAlertCost(alert);
  const details = [
    getWorkflowLabel(getWorkflowStatus(alert)),
    translate('alertsSummaryAssignee', { name: alert.assignedName || translate('unassigned') }),
    cost === null ? null : translate('alertsSummaryCost', { cost: formatAlertCost(cost) }),
    alert.resolutionNote || null,
  ].filter(Boolean).join(' | ');
  return `- ${getAlertTypeLabel(alert.type)}: ${alert.entityName} | ${details}`;
};

const matchesTypeFilter = (alert: Alert, filter: AlertTypeFilter): boolean =>
  filter === 'all'
  || alert.type === filter
  || (filter === 'expired_residency_cost'
    && alert.type === 'residency'
    && alert.daysLeft < 0
    && (alert.residencyRenewalCost ?? 0) > 0)
  || (filter === 'missing_residency_cost'
    && alert.type === 'residency'
    && alert.residencyRenewalCost === null);

const matchesAttentionFilter = (alert: Alert, filter: AlertAttentionFilter): boolean =>
  filter === 'all'
  || (filter === 'overdue' && alert.daysLeft < 0)
  || (filter === 'due_7_days' && alert.daysLeft >= 0 && alert.daysLeft <= 7)
  || (filter === 'unassigned' && !alert.assignedTo);

const isIsoDate = (value: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(value);

/**
 * يفلتر حسب نطاق تاريخ استحقاق تقويمي فعلي (قد يمتد عبر عدة أشهر، مثلاً "من 1 أغسطس إلى 15 سبتمبر")
 * — يستخدم للإجابة على أسئلة مثل "ما الإقامات التي قد تنتهي خلال هذه الفترة؟".
 */
const matchesDueDateRangeFilter = (alert: Alert, fromRaw: string, toRaw: string): boolean => {
  const from = isIsoDate(fromRaw) ? fromRaw : null;
  const to = isIsoDate(toRaw) ? toRaw : null;
  if (from !== null && alert.dueDate < from) return false;
  if (to !== null && alert.dueDate > to) return false;
  return true;
};

/**
 * تنبيه مؤجَّل لم يحن موعده بعد — «تأجيل» كان بلا أثر مرئي قبل ذلك: التنبيه يبقى في مكانه
 * بنفس درجة إلحاحه وشارة «مؤجل» فقط. يُستثنى من العرض الافتراضي ويعود تلقائياً يوم انتهاء
 * التأجيل، ويظل الوصول إليه متاحاً بفلتر حالة المتابعة = «مؤجل».
 */
export const isSnoozeHidden = (alert: Alert, todayIso: string): boolean => Boolean(
  getWorkflowStatus(alert) === 'snoozed'
  && alert.snoozedUntil
  && alert.snoozedUntil > todayIso,
);

export const filterAlerts = (alerts: Alert[], filters: AlertFilters, todayIso = ''): Alert[] =>
  alerts.filter((alert) =>
    matchesTypeFilter(alert, filters.type)
    && (filters.severity === 'all' || alert.severity === filters.severity)
    && (filters.workflow === 'all'
      ? !(todayIso && isSnoozeHidden(alert, todayIso))
      : getWorkflowStatus(alert) === filters.workflow)
    && matchesAttentionFilter(alert, filters.attention)
    && (filters.commercialRecord === 'all' || alert.commercialRecordName === filters.commercialRecord)
    && matchesDueDateRangeFilter(alert, filters.dueDateFrom, filters.dueDateTo)
    && matchesAlertSearch(alert, filters.search));

/** عدد المؤجَّلات المخفية ضمن بقية الفلاتر — يُعرض كمدخل صريح إليها بدلاً من إخفاء صامت. */
export const countHiddenSnoozedAlerts = (
  alerts: Alert[],
  filters: AlertFilters,
  todayIso: string,
): number => (filters.workflow === 'all'
  ? filterAlerts(alerts, { ...filters, workflow: 'snoozed' }).filter((alert) => isSnoozeHidden(alert, todayIso)).length
  : 0);

export const getCommercialRecords = (alerts: Alert[]): string[] => [...new Set(
  alerts
    .map((alert) => alert.commercialRecordName)
    .filter((record): record is string => Boolean(record)),
)].sort((a, b) => a.localeCompare(b, 'ar'));

export const hasActiveAlertFilters = (filters: AlertFilters): boolean => Boolean(
  filters.search.trim()
  || filters.type !== 'all'
  || filters.severity !== 'all'
  || filters.workflow !== 'all'
  || filters.attention !== 'all'
  || filters.commercialRecord !== 'all'
  || filters.dueDateFrom.trim()
  || filters.dueDateTo.trim(),
);

/**
 * فلاتر بطاقات الملخص (نشطة/متأخرة/خلال 7 أيام/غير مسندة/تكلفة الإقامات) — تلك البطاقات
 * أزرار تبديل تضبط type/attention بنفسها، فتُستبعد من حساب أرقامها حتى لا تُصفِّر بطاقة
 * نفسها عند تفعيلها، بينما تبقى بقية الفلاتر (الفترة، البحث، السجل...) فعّالة لتعكس فعلاً
 * ما يقع ضمنها — مثلاً تكلفة الإقامات المنتهية خلال فترة تاريخية محددة.
 */
export const getStatsFilters = (filters: AlertFilters): AlertFilters => ({
  ...filters,
  type: 'all',
  attention: 'all',
});

export const calculateAlertStats = (alerts: Alert[]): AlertStats => {
  const expiredResidencyAlerts = alerts.filter((alert) => alert.type === 'residency' && alert.daysLeft < 0);
  return {
    activeCount: alerts.length,
    overdueCount: alerts.filter((alert) => alert.daysLeft < 0).length,
    dueWithinWeekCount: alerts.filter((alert) => alert.daysLeft >= 0 && alert.daysLeft <= 7).length,
    unassignedCount: alerts.filter((alert) => !alert.assignedTo).length,
    expiredResidencyCost: expiredResidencyAlerts
      .reduce((total, alert) => total + (alert.residencyRenewalCost ?? 0), 0),
    expiredResidencyMissingCostCount: expiredResidencyAlerts
      .filter((alert) => alert.residencyRenewalCost === null).length,
  };
};

export type ResidencyRenewalCostSummary = {
  cost: number;
  missingCostCount: number;
};

/**
 * تكلفة تجديد كل الإقامات ضمن نطاق معيّن (منتهية بالفعل أو ستستحق قريباً) — بلا اشتراط
 * daysLeft < 0 كما فى calculateAlertStats. تُستخدم حين يُفعّل المستخدم فلتر فترة تاريخية
 * ليشوف إجمالي التكلفة المتوقعة خلالها (مثلاً: "من 1 أغسطس إلى 15 سبتمبر")، بعكس بطاقة
 * "تكلفة الإقامات المنتهية" الافتراضية التي تبقى مقصورة على المتأخر فعلياً فقط.
 */
export const calculateResidencyRenewalCost = (alerts: Alert[]): ResidencyRenewalCostSummary => {
  const residencyAlerts = alerts.filter((alert) => alert.type === 'residency');
  return {
    cost: residencyAlerts.reduce((total, alert) => total + (alert.residencyRenewalCost ?? 0), 0),
    missingCostCount: residencyAlerts.filter((alert) => alert.residencyRenewalCost === null).length,
  };
};

export type ResidencyCostCardViewModel = {
  /** مفتاح i18n لا نصاً — البطاقة هي من تترجمه، فتتبع لغة الواجهة. */
  titleKey: string;
  cost: number;
  missingCostCount: number;
  /**
   * الفلتر الذي يطبّقه الضغط على البطاقة. يتبع ما تعرضه فعلاً: `expired_residency_cost` يشترط
   * `daysLeft < 0`، فلو بقي مفعّلاً بعد تفعيل نطاق تاريخي لكان المبلغ المعروض (كل الإقامات ضمن
   * الفترة) لا يطابق القائمة الناتجة (المنتهية منها فقط).
   */
  filterType: Extract<AlertTypeFilter, 'expired_residency_cost' | 'residency'>;
};

/** يقرر ماذا تعرض بطاقة تكلفة الإقامات: المتأخر فعلاً افتراضياً، أو كل التكلفة ضمن الفترة إذا فُعِّل فلتر تاريخ. */
export const getResidencyCostCardViewModel = (
  hasDueDateRangeFilter: boolean,
  expiredStats: { expiredResidencyCost: number; expiredResidencyMissingCostCount: number },
  inRangeCost: ResidencyRenewalCostSummary,
): ResidencyCostCardViewModel => (hasDueDateRangeFilter
  ? {
    titleKey: 'alertsResidencyCostInRangeTitle',
    cost: inRangeCost.cost,
    missingCostCount: inRangeCost.missingCostCount,
    filterType: 'residency',
  }
  : {
    titleKey: 'alertsResidencyCostExpiredTitle',
    cost: expiredStats.expiredResidencyCost,
    missingCostCount: expiredStats.expiredResidencyMissingCostCount,
    filterType: 'expired_residency_cost',
  });

/** Builds the card strictly from the alerts currently left by the page filters. */
export const getResidencyCostCardForAlerts = (
  visibleAlerts: Alert[],
  hasDueDateRangeFilter: boolean,
): ResidencyCostCardViewModel => {
  const visibleStats = calculateAlertStats(visibleAlerts);
  return getResidencyCostCardViewModel(
    hasDueDateRangeFilter,
    {
      expiredResidencyCost: visibleStats.expiredResidencyCost,
      expiredResidencyMissingCostCount: visibleStats.expiredResidencyMissingCostCount,
    },
    calculateResidencyRenewalCost(visibleAlerts),
  );
};
