export interface PermissionPageEntry {
  key: string;
  labelAr: string;
  labelEn: string;
  noteAr?: string;
  noteEn?: string;
}

/**
 * Keys must match usePermissions(pageKey) and DEFAULT_PERMISSIONS in usePermissions.ts.
 * Labels align with routesManifest.ts (the sidebar).
 */
export const PERMISSION_PAGE_ENTRIES: PermissionPageEntry[] = [
  { key: 'dashboard', labelAr: 'لوحة التحكم', labelEn: 'Dashboard' },
  { key: 'employees', labelAr: 'الموظفون', labelEn: 'Employees' },
  { key: 'attendance', labelAr: 'الحضور والانصراف', labelEn: 'Attendance' },
  { key: 'leaves', labelAr: 'الإجازات', labelEn: 'Leaves' },
  { key: 'letters', labelAr: 'نماذج الخطابات', labelEn: 'Letter templates' },
  { key: 'alerts', labelAr: 'التنبيهات', labelEn: 'Alerts' },
  { key: 'apps', labelAr: 'التطبيقات', labelEn: 'Platforms' },
  {
    key: 'app_settings',
    labelAr: 'إعدادات المنصات',
    labelEn: 'Platform Settings',
    noteAr: 'صفحة فرعية من التطبيقات',
    noteEn: 'Sub-page under Platforms',
  },
  { key: 'orders', labelAr: 'الطلبات', labelEn: 'Orders' },
  {
    key: 'wallet',
    labelAr: 'المحفظة والعهد',
    labelEn: 'Wallet and Custody',
    noteAr: 'تبويب داخل الطلبات',
    noteEn: 'Tab inside Orders',
  },
  { key: 'fuel', labelAr: 'استهلاك المناديب', labelEn: 'Rider Consumption' },
  { key: 'employee_tiers', labelAr: 'الاتصالات', labelEn: 'Communications' },
  { key: 'salaries', labelAr: 'الرواتب', labelEn: 'Payroll' },
  {
    key: 'salary_schemes',
    labelAr: 'مخططات الرواتب',
    labelEn: 'Salary Schemes',
    noteAr: 'تبويب داخل الإعدادات',
    noteEn: 'Tab inside Settings',
  },
  { key: 'advances', labelAr: 'السلف ومخالفات الإقامة', labelEn: 'Advances and Residency Fines' },
  {
    key: 'finance',
    labelAr: 'صلاحيات المالية الداخلية',
    labelEn: 'Internal Finance Access',
    noteAr: 'بدون صفحة مستقلة — السلف والخصومات وقفل شهر الطلبات',
    noteEn: 'No standalone page — advances, deductions, and order month lock',
  },
  { key: 'vehicles', labelAr: 'المركبات', labelEn: 'Vehicles' },
  { key: 'vehicle_assignment', labelAr: 'توزيع المركبات', labelEn: 'Vehicle Assignment' },
  { key: 'maintenance', labelAr: 'الصيانة والمخزون', labelEn: 'Maintenance and Inventory' },
  {
    key: 'vehicle_report',
    labelAr: 'تقرير المركبة',
    labelEn: 'Vehicle Report',
    noteAr: 'صفحة فرعية من الصيانة والمخزون',
    noteEn: 'Sub-page under Maintenance & Inventory',
  },
  { key: 'violation_resolver', labelAr: 'المخالفات', labelEn: 'Violations' },
  {
    key: 'settings',
    labelAr: 'إعدادات النظام',
    labelEn: 'System Settings',
    noteAr: 'تشمل أيضاً صفحة تيليجرام',
    noteEn: 'Also covers the Telegram page',
  },
  {
    key: 'ai_analytics',
    labelAr: 'التحليلات الذكية',
    labelEn: 'AI Analytics',
    noteAr: 'ميزة داخلية بدون صفحة مستقلة (تحليل كشف الراتب)',
    noteEn: 'Internal feature without a standalone page (payslip analysis)',
  },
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
