/**
 * Keys must match usePermissions(pageKey) and DEFAULT_PERMISSIONS in usePermissions.ts
 */
export const PERMISSION_PAGE_ENTRIES: { key: string; labelAr: string; labelEn: string }[] = [
  { key: 'employees', labelAr: 'الموظفون', labelEn: 'Employees' },
  { key: 'dashboard', labelAr: 'لوحة التحكم', labelEn: 'Dashboard' },
  { key: 'attendance', labelAr: 'الحضور والانصراف', labelEn: 'Attendance' },
  { key: 'leaves', labelAr: 'الإجازات', labelEn: 'Leaves' },
  { key: 'letters', labelAr: 'نماذج الخطابات', labelEn: 'Letter templates' },
  { key: 'ai_analytics', labelAr: 'تحليلات ذكية', labelEn: 'AI analytics' },
  { key: 'orders', labelAr: 'الطلبات', labelEn: 'Orders' },
  { key: 'salaries', labelAr: 'الرواتب', labelEn: 'Salaries' },
  { key: 'advances', labelAr: 'السلف والخصومات', labelEn: 'Advances & deductions' },
  { key: 'vehicles', labelAr: 'المركبات', labelEn: 'Vehicles' },
  { key: 'alerts', labelAr: 'التنبيهات', labelEn: 'Alerts' },
  { key: 'settings', labelAr: 'الإعدادات', labelEn: 'Settings' },
  { key: 'apps', labelAr: 'التطبيقات', labelEn: 'Apps' },
  { key: 'app_settings', labelAr: 'إعدادات التطبيقات', labelEn: 'App settings' },
  { key: 'violation_resolver', labelAr: 'المخالفات', labelEn: 'Violations' },
  { key: 'vehicle_assignment', labelAr: 'تعيين المركبات', labelEn: 'Vehicle assignment' },
  { key: 'fuel', labelAr: 'استهلاك المناديب', labelEn: 'Rider consumption' },
  { key: 'maintenance', labelAr: 'الصيانة والمخزون', labelEn: 'Maintenance & inventory' },
  { key: 'vehicle_report', labelAr: 'تقرير المركبة', labelEn: 'Vehicle report' },
  { key: 'employee_tiers', labelAr: 'الاتصالات', labelEn: 'Communications' },
  { key: 'finance', labelAr: 'المالية (السلف والخصومات وقفل شهر الطلبات)', labelEn: 'Finance (advances, deductions, order month lock)' },
  { key: 'salary_schemes', labelAr: 'إسكيمات الرواتب', labelEn: 'Salary schemes' },
  { key: 'wallet', labelAr: 'المحفظة', labelEn: 'Wallet' },
];

/**
 * Pages whose database checks use the approve / pay capabilities
 * (has_permission('<key>', 'approve' | 'pay')). Every other page only has
 * view / edit / delete, so its approve and pay flags are always false.
 */
const APPROVAL_PAGE_KEYS: ReadonlySet<string> = new Set(['salaries', 'leaves', 'letters']);
const PAYMENT_PAGE_KEYS: ReadonlySet<string> = new Set(['salaries']);

export function pageHasApproval(pageKey: string): boolean {
  return APPROVAL_PAGE_KEYS.has(pageKey);
}

export function pageHasPayment(pageKey: string): boolean {
  return PAYMENT_PAGE_KEYS.has(pageKey);
}
