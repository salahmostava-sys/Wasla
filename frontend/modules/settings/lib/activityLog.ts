import { format } from 'date-fns';
import { isProtectedAuditKey, redactAuditValue } from './activityLogPrivacy';
import { tl } from '@app/i18n/literals';

export interface AuditLog {
  id: string;
  table_name: string;
  action: string;
  user_id: string | null;
  record_id: string | null;
  old_value: Record<string, unknown> | null;
  new_value: Record<string, unknown> | null;
  created_at: string;
  profile?: { name: string | null; email: string | null } | null;
}

export interface UserProfile {
  id: string;
  name: string | null;
  email: string | null;
}

export type ReferenceLabels = Record<string, string>;

export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const actionColors: Record<string, string> = {
  INSERT: 'bg-success/10 text-success border-success/20',
  UPDATE: 'bg-warning/10 text-warning border-warning/20',
  DELETE: 'bg-destructive/10 text-destructive border-destructive/20',
};

export const actionLabels: Record<string, { ar: string; en: string }> = {
  INSERT: { ar: 'إضافة', en: 'Create' },
  UPDATE: { ar: 'تعديل', en: 'Update' },
  DELETE: { ar: 'حذف', en: 'Delete' },
  'auth.login': { ar: 'تسجيل الدخول', en: 'Sign in' },
  'users.delete': { ar: 'حذف مستخدم', en: 'Delete user' },
  'users.role_change': { ar: 'تغيير دور مستخدم', en: 'Change user role' },
  'users.update': { ar: 'تعديل مستخدم', en: 'Update user' },
  'permissions.reset_to_role_defaults': { ar: 'إعادة ضبط الصلاحيات', en: 'Reset permissions' },
  'permissions.update': { ar: 'تعديل الصلاحيات', en: 'Update permissions' },
  'salary_records.import_excel': { ar: 'استيراد الرواتب', en: 'Import salaries' },
  'employees.export': { ar: 'تصدير الموظفين', en: 'Export employees' },
  'employees.import_arabic_template': { ar: 'استيراد الموظفين', en: 'Import employees' },
  'employees.update': { ar: 'تعديل موظف', en: 'Update employee' },
  'employees.create': { ar: 'إضافة موظف', en: 'Create employee' },
  telegram_campaign_delivery_completed: { ar: 'اكتمال إرسال حملة تيليجرام', en: 'Telegram campaign delivery completed' },
  telegram_delivery_retry_invoked: { ar: 'إعادة محاولة إرسال تيليجرام', en: 'Retry Telegram delivery' },
  telegram_actor_mapping_updated: { ar: 'تحديث ربط مستخدم تيليجرام', en: 'Update Telegram user mapping' },
  telegram_actor_mapping_revoked: { ar: 'إلغاء ربط مستخدم تيليجرام', en: 'Revoke Telegram user mapping' },
  telegram_operations_alert_config_updated: { ar: 'تحديث تنبيهات التشغيل في تيليجرام', en: 'Update Telegram operations alerts' },
};

export const getActionColor = (action: string) => {
  if (actionColors[action]) return actionColors[action];
  if (action.endsWith('.delete')) return actionColors.DELETE;
  if (action.endsWith('.create')) return actionColors.INSERT;
  if (action.includes('update') || action.includes('change') || action.includes('reset'))
    return actionColors.UPDATE;
  return 'bg-primary/10 text-primary border-primary/20';
};

export const tableLabels: Record<string, { ar: string; en: string }> = {
  // Core HR
  employees: { ar: 'الموظفون', en: 'Employees' },
  letters: { ar: 'الخطابات', en: 'Letters' },
  company_letterhead: { ar: 'ختم وتوقيع المنشأة', en: 'Company stamp and signature' },
  employee_scheme: { ar: 'سكيم الموظف', en: 'Employee Scheme' },
  employee_tiers: { ar: 'الاتصالات', en: 'Communications' },
  employee_roles: { ar: 'أدوار الموظفين', en: 'Employee Roles' },
  employee_targets: { ar: 'أهداف الموظفين', en: 'Employee Targets' },
  attendance: { ar: 'الحضور', en: 'Attendance' },
  attendance_status_configs: { ar: 'إعدادات حالات الحضور', en: 'Attendance Status Settings' },
  daily_shifts: { ar: 'الدوام', en: 'Shifts' },
  leave_requests: { ar: 'طلبات الإجازة', en: 'Leave Requests' },
  hr_performance_reviews: { ar: 'تقييمات الأداء', en: 'Performance Reviews' },
  departments: { ar: 'الأقسام', en: 'Departments' },
  positions: { ar: 'المسميات الوظيفية', en: 'Positions' },
  advances: { ar: 'السلف', en: 'Advances' },
  advance_installments: { ar: 'أقساط السلف', en: 'Advance Installments' },
  salary_records: { ar: 'الرواتب', en: 'Salaries' },
  salary_deductions: { ar: 'خصومات الرواتب', en: 'Salary Deductions' },
  external_deductions: { ar: 'الخصومات الخارجية', en: 'External Deductions' },
  // Orders
  daily_orders: { ar: 'الطلبات', en: 'Orders' },
  order_import_batches: { ar: 'دفعات استيراد الطلبات', en: 'Order Import Batches' },
  apps: { ar: 'التطبيقات', en: 'Apps' },
  app_monthly_activations: { ar: 'تفعيل التطبيقات الشهري', en: 'Monthly App Activations' },
  app_targets: { ar: 'أهداف التطبيقات', en: 'App Targets' },
  employee_apps: { ar: 'تعيينات التطبيقات', en: 'Employee Apps' },
  platform_accounts: { ar: 'حسابات المنصات', en: 'Platform Accounts' },
  account_assignments: { ar: 'تعيين الحسابات', en: 'Account Assignments' },
  // Vehicles
  vehicles: { ar: 'المركبات', en: 'Vehicles' },
  vehicle_assignments: { ar: 'تسليم العهد', en: 'Vehicle Assignments' },
  vehicle_documents: { ar: 'مستندات المركبات', en: 'Vehicle Documents' },
  vehicle_mileage: { ar: 'عداد المركبات', en: 'Vehicle Mileage' },
  vehicle_mileage_daily: { ar: 'عداد المركبات اليومي', en: 'Daily Vehicle Mileage' },
  fuel_records: { ar: 'سجل الوقود', en: 'Fuel Records' },
  maintenance_records: { ar: 'صيانة المركبات', en: 'Maintenance' },
  maintenance_logs: { ar: 'سجلات الصيانة', en: 'Maintenance Logs' },
  maintenance_parts: { ar: 'قطع الصيانة', en: 'Maintenance Parts' },
  spare_parts: { ar: 'قطع الغيار', en: 'Spare Parts' },
  vehicle_fines: { ar: 'مخالفات المركبات', en: 'Vehicle Fines' },
  // Finance
  employee_wallet_transactions: { ar: 'حركات محفظة الموظف', en: 'Employee Wallet Transactions' },
  treasury_accounts: { ar: 'حسابات الخزينة', en: 'Treasury Accounts' },
  treasury_categories: { ar: 'تصنيفات الخزينة', en: 'Treasury Categories' },
  treasury_transactions: { ar: 'حركات الخزينة', en: 'Treasury Transactions' },
  finance_transactions: { ar: 'الحركات المالية', en: 'Finance Transactions' },
  // System
  alerts: { ar: 'التنبيهات', en: 'Alerts' },
  profiles: { ar: 'الملفات الشخصية', en: 'Profiles' },
  user_roles: { ar: 'الأدوار', en: 'Roles' },
  user_permissions: { ar: 'الصلاحيات', en: 'Permissions' },
  'auth.users': { ar: 'المستخدمون', en: 'Users' },
  system: { ar: 'النظام', en: 'System' },
  system_settings: { ar: 'إعدادات النظام', en: 'System Settings' },
  trade_registers: { ar: 'السجل التجاري', en: 'Trade Registers' },
  commercial_records: { ar: 'السجلات التجارية', en: 'Commercial Records' },
  salary_slips: { ar: 'قسائم الرواتب', en: 'Salary Slips' },
  slip_templates: { ar: 'قوالب القسائم', en: 'Slip Templates' },
  salary_schemes: { ar: 'سكيمات الرواتب', en: 'Salary Schemes' },
  salary_scheme_tiers: { ar: 'شرائح سكيمات الرواتب', en: 'Salary Scheme Tiers' },
  salary_tiers: { ar: 'شرائح الرواتب', en: 'Salary Tiers' },
  salary_drafts: { ar: 'مسودات الرواتب', en: 'Salary Drafts' },
  salary_month_snapshots: { ar: 'لقطات الرواتب الشهرية', en: 'Salary Month Snapshots' },
  salary_slip_templates: { ar: 'قوالب قسائم الرواتب', en: 'Salary Slip Templates' },
  scheme_month_snapshots: { ar: 'لقطات السكيم الشهرية', en: 'Scheme Month Snapshots' },
  pricing_rules: { ar: 'قواعد التسعير', en: 'Pricing Rules' },
  locked_months: { ar: 'الشهور المقفلة', en: 'Locked Months' },
  app_hybrid_rules: { ar: 'قواعد الرواتب المختلطة', en: 'Hybrid Rules' },
  leave_ledger: { ar: 'حركات رصيد الإجازات', en: 'Leave Ledger' },
  leave_policies: { ar: 'سياسات الإجازات', en: 'Leave Policies' },
  leave_types: { ar: 'أنواع الإجازات', en: 'Leave Types' },
  public_holidays: { ar: 'العطلات الرسمية', en: 'Public Holidays' },
  maintenance_invoices: { ar: 'فواتير الصيانة', en: 'Maintenance Invoices' },
  maintenance_invoice_items: { ar: 'بنود فواتير الصيانة', en: 'Maintenance Invoice Items' },
  vehicle_rental_assignments: { ar: 'عقود إيجار المركبات', en: 'Vehicle Rental Assignments' },
  rental_violation_charges: { ar: 'رسوم مخالفات الإيجار', en: 'Rental Violation Charges' },
  supervisor_employee_assignments: { ar: 'تعيينات المشرفين', en: 'Supervisor Assignments' },
  violation_review_queue: { ar: 'مراجعات المخالفات', en: 'Violation Reviews' },
  pl_records: { ar: 'سجل الأرباح والخسائر', en: 'Profit and Loss' },
  roles: { ar: 'تعريف الأدوار', en: 'Roles' },
  telegram_settings: { ar: 'إعدادات تليجرام', en: 'Telegram Settings' },
  telegram_actor_mappings: { ar: 'ربط مستخدمي تليجرام', en: 'Telegram Users' },
  telegram_operations_alert_config: {
    ar: 'إعدادات تنبيهات تليجرام',
    en: 'Telegram Alert Settings',
  },
  telegram_data_campaigns: { ar: 'حملات تليجرام', en: 'Telegram Campaigns' },
  telegram_rider_requests: { ar: 'طلبات مندوبي تليجرام', en: 'Telegram Rider Requests' },
  telegram_violation_acknowledgements: {
    ar: 'إقرارات المخالفات',
    en: 'Violation Acknowledgements',
  },
};

export const isAuditActionFilter = (value: unknown): value is string =>
  typeof value === 'string' && (value === 'all' || value in actionLabels);

export const isAuditTableFilter = (value: unknown): value is string =>
  typeof value === 'string' && (value === 'all' || value in tableLabels);

/** Arabic labels for common DB field names */
export const FIELD_LABELS: Record<string, string> = {
  name: 'الاسم',
  name_en: 'الاسم (إنجليزي)',
  status: 'الحالة',
  salary: 'الراتب',
  amount: 'المبلغ',
  date: 'التاريخ',
  notes: 'ملاحظات',
  letter_number: 'رقم الخطاب',
  template_key: 'نوع النموذج',
  letter_date: 'تاريخ الخطاب',
  printed_at: 'تاريخ إصدار الخطاب',
  recipient: 'المستلم',
  salutation: 'التحية',
  subject: 'عنوان الخطاب',
  body: 'نص الخطاب',
  fields: 'بيانات النموذج',
  letterhead: 'بيانات التوقيع والختم',
  manager_name: 'اسم المدير',
  manager_title: 'مسمى المدير',
  stamp_path: 'ختم المنشأة',
  signature_path: 'توقيع المدير',
  employee_id: 'اسم الموظف',
  app_id: 'التطبيق',
  hours_worked: 'ساعات العمل',
  attendance_status: 'حالة الحضور',
  start_date: 'تاريخ البداية',
  end_date: 'تاريخ النهاية',
  leave_type: 'نوع الإجازة',
  leave_status: 'حالة الطلب',
  rating: 'التقييم',
  review_date: 'تاريخ التقييم',
  document_type: 'نوع الوثيقة',
  expiry_date: 'تاريخ الانتهاء',
  brand_color: 'لون التطبيق',
  salary_type: 'نوع الراتب',
  total_amount: 'الإجمالي',
  net_amount: 'الصافي',
  deduction_amount: 'الخصم',
  phone: 'الجوال',
  email: 'البريد الإلكتروني',
  role: 'الدور',
  orders_count: 'عدد الطلبات',
  source: 'المصدر',
  month_year: 'الشهر',
  payment_method: 'طريقة الدفع',
  manual_deduction: 'خصم يدوي',
  manual_deduction_note: 'ملاحظة الخصم',
  license_plate: 'رقم اللوحة',
  model: 'الموديل',
  year: 'السنة',
  color: 'اللون',
  is_active: 'الحالة',
  can_view: 'صلاحية العرض',
  can_edit: 'صلاحية التعديل',
  can_delete: 'صلاحية الحذف',
  permission_key: 'الصفحة',
  meta: 'بيانات إضافية',
  target_user_role: 'دور المستخدم',
  operations: 'العمليات',
  username: 'اسم المستخدم',
  created_at: 'تاريخ الإنشاء',
  updated_at: 'تاريخ آخر تعديل',
  created_by: 'أُنشئ بواسطة',
  updated_by: 'عُدّل بواسطة',
  bank_account_number: 'الحساب البنكي',
  iban: 'الآيبان',
  sponsorship_status: 'حالة الكفالة',
  national_id: 'رقم الهوية',
  nationality: 'الجنسية',
  city: 'المدينة',
  cities: 'المدن',
  job_title: 'المسمى الوظيفي',
  base_salary: 'الراتب الأساسي',
  qiwa_contract_value: 'قيمة عقد قوى',
  license_status: 'حالة الرخصة',
  license_expiry: 'انتهاء الرخصة',
  residency_expiry: 'انتهاء الإقامة',
  health_insurance_expiry: 'انتهاء التأمين الصحي',
  probation_end_date: 'انتهاء التجربة أو تاريخ الخروج',
  join_date: 'تاريخ الانضمام',
  birth_date: 'تاريخ الميلاد',
  check_in: 'وقت الحضور',
  check_out: 'وقت الانصراف',
  shift_id: 'الدوام',
  vehicle_id: 'المركبة',
  scheme_id: 'سكيم الراتب',
  price_per_order: 'سعر الطلب',
  net_salary: 'صافي الراتب',
  is_approved: 'اعتماد الراتب',
  is_paid: 'صرف الراتب',
  bot_token: 'رمز البوت',
  key: 'الإعداد',
  value: 'القيمة',
};

export const TECHNICAL_FIELDS = new Set([
  'id',
  'created_at',
  'updated_at',
  'created_by',
  'updated_by',
  'import_batch_id',
  '__audit_changed_fields',
]);

export const toShortText = (value: unknown) => {
  if (value === null || value === undefined) return '—';
  const str = typeof value === 'string' ? value : (JSON.stringify(value) ?? String(value));
  return str.length > 60 ? `${str.slice(0, 60)}…` : str;
};

export const isRecordValue = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Database JSON may contain a scalar in older application-level events. */
export const auditSnapshot = (value: unknown): Record<string, unknown> | null =>
  isRecordValue(value) ? value : null;

export const toReadableValue = (
  key: string,
  value: unknown,
  referenceLabels: ReferenceLabels = {},
) => {
  if (isProtectedAuditKey(key) || value === '[REDACTED]') return tl('محمي');
  if (isMissingAuditValue(value)) return tl('غير محدد');
  return readableAuditValue(key, value, referenceLabels);
};

function isMissingAuditValue(value: unknown): boolean {
  return value === null || value === undefined || value === '';
}

function readableAuditValue(key: string, value: unknown, referenceLabels: ReferenceLabels): string {
  if (typeof value === 'boolean') return value ? tl('نعم') : tl('لا');
  if (typeof value === 'number') return value.toLocaleString('en-US');
  if (typeof value === 'string') return readableAuditString(key, value, referenceLabels);
  return readableAuditObject(value);
}

function readableAuditObject(value: unknown): string {
  return JSON.stringify(redactAuditValue(value), null, 2) ?? String(value);
}

export const visibleEntries = (value: Record<string, unknown>) =>
  Object.entries(value).filter(([key]) => !TECHNICAL_FIELDS.has(key));

export const fieldLabel = (key: string) => FIELD_LABELS[key] ?? key.replaceAll('_', ' ');

export const collectAuditReferenceIds = (logs: AuditLog[]) => {
  const employeeIds = new Set<string>();
  const appIds = new Set<string>();

  logs.forEach((log) => {
    [log.old_value, log.new_value].forEach((payload) => {
      if (!payload) return;
      const employeeId = payload.employee_id;
      const appId = payload.app_id;
      if (typeof employeeId === 'string' && UUID_PATTERN.test(employeeId))
        employeeIds.add(employeeId);
      if (typeof appId === 'string' && UUID_PATTERN.test(appId)) appIds.add(appId);
    });
  });

  return {
    employeeIds: Array.from(employeeIds),
    appIds: Array.from(appIds),
  };
};

export const changedEntriesForKeys = (
  log: AuditLog,
  keys: string[],
  referenceLabels: ReferenceLabels,
) => {
  const oldValue = redactAuditValue(log.old_value ?? {}) as Record<string, unknown>;
  const newValue = redactAuditValue(log.new_value ?? {}) as Record<string, unknown>;
  return keys
    .filter((key) => hasRecordedFieldChange(log, key))
    .map((key) => ({
      key,
      label: fieldLabel(key),
      before: toReadableValue(key, oldValue[key], referenceLabels),
      after: toReadableValue(key, newValue[key], referenceLabels),
    }));
};

/** The trigger keeps changed field names even when both values are redacted. */
function hasRecordedFieldChange(log: AuditLog, key: string): boolean {
  const recorded = log.new_value?.__audit_changed_fields;
  if (Array.isArray(recorded) && recorded.includes(key)) return true;
  return JSON.stringify(log.old_value?.[key]) !== JSON.stringify(log.new_value?.[key]);
}

export const auditPayloadKeys = (log: AuditLog) =>
  Array.from(new Set([...Object.keys(log.old_value ?? {}), ...Object.keys(log.new_value ?? {})]));

export const changedEntries = (log: AuditLog, referenceLabels: ReferenceLabels = {}) =>
  changedEntriesForKeys(
    log,
    auditPayloadKeys(log).filter((key) => !TECHNICAL_FIELDS.has(key)),
    referenceLabels,
  );

export const allChangedEntries = (log: AuditLog, referenceLabels: ReferenceLabels = {}) =>
  changedEntriesForKeys(
    log,
    auditPayloadKeys(log).filter((key) => key !== '__audit_changed_fields'),
    referenceLabels,
  );

export const payloadEntries = (log: AuditLog, referenceLabels: ReferenceLabels = {}) => {
  const rawPayload =
    log.action === 'DELETE' ? (log.old_value ?? {}) : (log.new_value ?? log.old_value ?? {});
  const payload = redactAuditValue(rawPayload) as Record<string, unknown>;

  return Object.entries(payload)
    .filter(([key]) => !TECHNICAL_FIELDS.has(key))
    .flatMap(([key, value]) => {
      // Application-level audit events are stored as { meta: {...} }. Flattening
      // that envelope makes every recorded field visible instead of printing one
      // clipped JSON blob (permissions.update and auth.login are common examples).
      if (key === 'meta' && isRecordValue(value)) {
        return Object.entries(value).map(([metaKey, metaValue]) => ({
          key: `meta.${metaKey}`,
          label: fieldLabel(metaKey),
          value: toReadableValue(metaKey, metaValue, referenceLabels),
        }));
      }

      return [
        {
          key,
          label: fieldLabel(key),
          value: toReadableValue(key, value, referenceLabels),
        },
      ];
    });
};

/** Keep each row brief while making omitted changes explicit. */
export const buildChangeSummary = (log: AuditLog, referenceLabels: ReferenceLabels = {}) => {
  if (log.action === 'UPDATE') {
    const changes = changedEntries(log, referenceLabels);
    const summaries = changes.map(
      (entry) => `${entry.label}: ${toShortText(entry.before)} ← ${toShortText(entry.after)}`,
    );
    return compactChangeSummary(summaries);
  }
  const summaries = payloadEntries(log, referenceLabels).map(
    (entry) => `${entry.label}: ${toShortText(entry.value)}`,
  );
  return compactChangeSummary(summaries);
};

/** Tell readers when the expanded view contains further fields. */
function compactChangeSummary(summaries: string[]): string {
  const visible = summaries.slice(0, 3).join(' | ');
  const remaining = summaries.length - 3;
  if (remaining <= 0) return visible;
  const suffix = remaining === 1 ? tl('وتغيير آخر') : tl('و{{remaining}} تغييرات أخرى', { remaining });
  return `${visible} | ${suffix}`;
}

/** Identify the affected record before presenting the individual changes. */
export function auditRecordLabel(log: AuditLog, referenceLabels: ReferenceLabels = {}): string {
  const payload = log.new_value ?? log.old_value ?? {};
  for (const key of ['letter_number', 'name', 'employee_id', 'license_plate', 'app_id', 'key']) {
    const value = payload[key];
    const label = auditRecordFieldLabel(key, value, referenceLabels);
    if (label) return label;
  }
  return auditTableLabel(log.table_name);
}

function auditTableLabel(tableName: string): string {
  return tableLabels[tableName]?.ar ?? tableName;
}

export const hasPayload = (log: AuditLog) =>
  Boolean(
    (log.old_value && Object.keys(log.old_value).length > 0) ||
      (log.new_value && Object.keys(log.new_value).length > 0),
  );

/** Avatar initial letter for user display */
export const avatarChar = (profile: { name: string | null; email: string | null }) =>
  ((profile.name || profile.email || '?')[0] ?? '?').toUpperCase();

/** Resolve display name from profile */
export const displayName = (
  profile: { name: string | null; email: string | null } | null | undefined,
) => {
  if (!profile) return null;
  return profile.name || profile.email?.split('@')[0] || 'مستخدم';
};

export function resolveUserLabel(
  profile: { name: string | null; email: string | null } | null | undefined,
  userId: string | null,
): string {
  if (profile) return displayName(profile) ?? tl('مستخدم');
  if (userId) return tl('مستخدم محذوف');
  return tl('النظام');
}

function readableAuditString(key: string, value: string, referenceLabels: ReferenceLabels): string {
  if ((key.endsWith('_id') || key === 'id') && referenceLabels[value])
    return referenceLabels[value];
  if (/^\d{4}-\d{2}-\d{2}T/.test(value)) return format(new Date(value), 'yyyy-MM-dd HH:mm');
  return value;
}

function auditRecordFieldLabel(
  key: string,
  value: unknown,
  referenceLabels: ReferenceLabels,
): string | undefined {
  if (typeof value !== 'string') return undefined;
  if (!value) return undefined;
  if (referenceLabels[value]) return referenceLabels[value];
  if (['employee_id', 'app_id'].includes(key)) return undefined;
  return value;
}
