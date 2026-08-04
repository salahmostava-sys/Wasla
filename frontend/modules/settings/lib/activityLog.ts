import { format } from 'date-fns';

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
};

export const getActionColor = (action: string) => {
  if (actionColors[action]) return actionColors[action];
  if (action.endsWith('.delete')) return actionColors.DELETE;
  if (action.endsWith('.create')) return actionColors.INSERT;
  if (action.includes('update') || action.includes('change') || action.includes('reset')) return actionColors.UPDATE;
  return 'bg-primary/10 text-primary border-primary/20';
};

export const tableLabels: Record<string, { ar: string; en: string }> = {
  // Core HR
  employees:              { ar: 'الموظفون', en: 'Employees' },
  employee_scheme:        { ar: 'سكيم الموظف', en: 'Employee Scheme' },
  employee_tiers:         { ar: 'شرائح الموظفين', en: 'Employee Tiers' },
  employee_roles:         { ar: 'أدوار الموظفين', en: 'Employee Roles' },
  employee_targets:       { ar: 'أهداف الموظفين', en: 'Employee Targets' },
  attendance:             { ar: 'الحضور', en: 'Attendance' },
  attendance_status_configs: { ar: 'إعدادات حالات الحضور', en: 'Attendance Status Settings' },
  daily_shifts:           { ar: 'الدوام', en: 'Shifts' },
  leave_requests:         { ar: 'طلبات الإجازة', en: 'Leave Requests' },
  hr_performance_reviews: { ar: 'تقييمات الأداء', en: 'Performance Reviews' },
  departments:            { ar: 'الأقسام', en: 'Departments' },
  positions:              { ar: 'المسميات الوظيفية', en: 'Positions' },
  advances:               { ar: 'السلف', en: 'Advances' },
  advance_installments:   { ar: 'أقساط السلف', en: 'Advance Installments' },
  salary_records:         { ar: 'الرواتب', en: 'Salaries' },
  salary_deductions:      { ar: 'خصومات الرواتب', en: 'Salary Deductions' },
  external_deductions:    { ar: 'الخصومات الخارجية', en: 'External Deductions' },
  // Orders
  daily_orders:           { ar: 'الطلبات', en: 'Orders' },
  order_import_batches:   { ar: 'دفعات استيراد الطلبات', en: 'Order Import Batches' },
  apps:                   { ar: 'التطبيقات', en: 'Apps' },
  app_monthly_activations:{ ar: 'تفعيل التطبيقات الشهري', en: 'Monthly App Activations' },
  app_targets:            { ar: 'أهداف التطبيقات', en: 'App Targets' },
  employee_apps:          { ar: 'تعيينات التطبيقات', en: 'Employee Apps' },
  platform_accounts:      { ar: 'حسابات المنصات', en: 'Platform Accounts' },
  account_assignments:    { ar: 'تعيين الحسابات', en: 'Account Assignments' },
  // Vehicles
  vehicles:               { ar: 'المركبات', en: 'Vehicles' },
  vehicle_assignments:    { ar: 'تسليم العهد', en: 'Vehicle Assignments' },
  vehicle_documents:      { ar: 'مستندات المركبات', en: 'Vehicle Documents' },
  vehicle_mileage:        { ar: 'عداد المركبات', en: 'Vehicle Mileage' },
  vehicle_mileage_daily:  { ar: 'عداد المركبات اليومي', en: 'Daily Vehicle Mileage' },
  fuel_records:           { ar: 'سجل الوقود', en: 'Fuel Records' },
  maintenance_records:    { ar: 'صيانة المركبات', en: 'Maintenance' },
  maintenance_logs:       { ar: 'سجلات الصيانة', en: 'Maintenance Logs' },
  maintenance_parts:      { ar: 'قطع الصيانة', en: 'Maintenance Parts' },
  spare_parts:            { ar: 'قطع الغيار', en: 'Spare Parts' },
  vehicle_fines:          { ar: 'مخالفات المركبات', en: 'Vehicle Fines' },
  // Finance
  employee_wallet_transactions: { ar: 'حركات محفظة الموظف', en: 'Employee Wallet Transactions' },
  treasury_accounts:      { ar: 'حسابات الخزينة', en: 'Treasury Accounts' },
  treasury_categories:    { ar: 'تصنيفات الخزينة', en: 'Treasury Categories' },
  treasury_transactions:  { ar: 'حركات الخزينة', en: 'Treasury Transactions' },
  finance_transactions:   { ar: 'الحركات المالية', en: 'Finance Transactions' },
  // System
  alerts:                 { ar: 'التنبيهات', en: 'Alerts' },
  profiles:               { ar: 'الملفات الشخصية', en: 'Profiles' },
  user_roles:             { ar: 'الأدوار', en: 'Roles' },
  user_permissions:       { ar: 'الصلاحيات', en: 'Permissions' },
  'auth.users':           { ar: 'المستخدمون', en: 'Users' },
  system:                 { ar: 'النظام', en: 'System' },
  system_settings:        { ar: 'إعدادات النظام', en: 'System Settings' },
  trade_registers:        { ar: 'السجل التجاري', en: 'Trade Registers' },
  commercial_records:     { ar: 'السجلات التجارية', en: 'Commercial Records' },
  salary_slips:           { ar: 'قسائم الرواتب', en: 'Salary Slips' },
  slip_templates:         { ar: 'قوالب القسائم', en: 'Slip Templates' },
  salary_schemes:         { ar: 'سكيمات الرواتب', en: 'Salary Schemes' },
  salary_scheme_tiers:    { ar: 'شرائح سكيمات الرواتب', en: 'Salary Scheme Tiers' },
  salary_tiers:           { ar: 'شرائح الرواتب', en: 'Salary Tiers' },
  salary_drafts:          { ar: 'مسودات الرواتب', en: 'Salary Drafts' },
  salary_month_snapshots: { ar: 'لقطات الرواتب الشهرية', en: 'Salary Month Snapshots' },
  salary_slip_templates:  { ar: 'قوالب قسائم الرواتب', en: 'Salary Slip Templates' },
  scheme_month_snapshots: { ar: 'لقطات السكيم الشهرية', en: 'Scheme Month Snapshots' },
  pricing_rules:          { ar: 'قواعد التسعير', en: 'Pricing Rules' },
  locked_months:          { ar: 'الشهور المقفلة', en: 'Locked Months' },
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
};

export const TECHNICAL_FIELDS = new Set([
  'id',
  'created_at',
  'updated_at',
  'created_by',
  'updated_by',
  'import_batch_id',
]);

export const toShortText = (value: unknown) => {
  if (value === null || value === undefined) return '—';
  const str = typeof value === 'string' ? value : (JSON.stringify(value) ?? String(value));
  return str.length > 60 ? `${str.slice(0, 60)}…` : str;
};

export const isRecordValue = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const toReadableValue = (key: string, value: unknown, referenceLabels: ReferenceLabels = {}) => {
  if (value === null || value === undefined || value === '') return 'غير محدد';
  if (typeof value === 'boolean') return value ? 'نعم' : 'لا';
  if (typeof value === 'number') return value.toLocaleString('en-US');
  if (typeof value === 'string') {
    if ((key.endsWith('_id') || key === 'id') && referenceLabels[value]) return referenceLabels[value];
    if (/^\d{4}-\d{2}-\d{2}T/.test(value)) return format(new Date(value), 'yyyy-MM-dd HH:mm');
    return value;
  }
  return JSON.stringify(value, null, 2) ?? String(value);
};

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
      if (typeof employeeId === 'string' && UUID_PATTERN.test(employeeId)) employeeIds.add(employeeId);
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
  const oldValue = log.old_value || {};
  const newValue = log.new_value || {};
  return keys
    .filter((key) => JSON.stringify(oldValue[key]) !== JSON.stringify(newValue[key]))
    .map((key) => ({
      key,
      label: fieldLabel(key),
      before: toReadableValue(key, oldValue[key], referenceLabels),
      after: toReadableValue(key, newValue[key], referenceLabels),
    }));
};

export const auditPayloadKeys = (log: AuditLog) => Array.from(new Set([
  ...Object.keys(log.old_value ?? {}),
  ...Object.keys(log.new_value ?? {}),
]));

export const changedEntries = (log: AuditLog, referenceLabels: ReferenceLabels = {}) =>
  changedEntriesForKeys(
    log,
    auditPayloadKeys(log).filter((key) => !TECHNICAL_FIELDS.has(key)),
    referenceLabels,
  );

export const allChangedEntries = (log: AuditLog, referenceLabels: ReferenceLabels = {}) =>
  changedEntriesForKeys(log, auditPayloadKeys(log), referenceLabels);

export const payloadEntries = (log: AuditLog, referenceLabels: ReferenceLabels = {}) => {
  const payload = log.action === 'DELETE'
    ? (log.old_value ?? {})
    : (log.new_value ?? log.old_value ?? {});

  return Object.entries(payload).flatMap(([key, value]) => {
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

    return [{
      key,
      label: fieldLabel(key),
      value: toReadableValue(key, value, referenceLabels),
    }];
  });
};

export const buildChangeSummary = (log: AuditLog, referenceLabels: ReferenceLabels = {}) => {
  const oldV = log.old_value || {};
  const newV = log.new_value || {};

  if (log.action === 'INSERT') {
    return visibleEntries(newV)
      .slice(0, 3)
      .map(([key, value]) => `${fieldLabel(key)}: ${toShortText(toReadableValue(key, value, referenceLabels))}`)
      .join(' | ');
  }
  if (log.action === 'DELETE') {
    return visibleEntries(oldV)
      .slice(0, 3)
      .map(([key, value]) => `${fieldLabel(key)}: ${toShortText(toReadableValue(key, value, referenceLabels))}`)
      .join(' | ');
  }
  if (log.action === 'UPDATE') {
    return changedEntries(log, referenceLabels)
      .slice(0, 3)
      .map((entry) => `${entry.label}: ${entry.before} ← ${entry.after}`)
      .join(' | ');
  }
  return payloadEntries(log, referenceLabels)
    .slice(0, 3)
    .map((entry) => `${entry.label}: ${toShortText(entry.value)}`)
    .join(' | ');
};

export const hasPayload = (log: AuditLog) =>
  Boolean(
    (log.old_value && Object.keys(log.old_value).length > 0) ||
      (log.new_value && Object.keys(log.new_value).length > 0)
  );

/** Avatar initial letter for user display */
export const avatarChar = (profile: { name: string | null; email: string | null }) =>
  ((profile.name || profile.email || '?')[0] ?? '?').toUpperCase();

/** Resolve display name from profile */
export const displayName = (profile: { name: string | null; email: string | null } | null | undefined) => {
  if (!profile) return null;
  return profile.name || profile.email?.split('@')[0] || 'مستخدم';
};

export function resolveUserLabel(
  profile: { name: string | null; email: string | null } | null | undefined,
  userId: string | null,
): string {
  if (profile) return displayName(profile) ?? 'مستخدم';
  if (userId) return 'مستخدم محذوف';
  return 'النظام';
}
