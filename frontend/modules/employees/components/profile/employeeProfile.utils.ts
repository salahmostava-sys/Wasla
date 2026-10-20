 
import { getEmployeeCities } from '@modules/employees/lib/employeeUtils';
import { cityLabel } from '@modules/employees/lib/employeeCity';
import { EMPTY_DATA_PLACEHOLDER } from '@modules/employees/lib/employeeColumns';
import { Employee, MonthlyOrders, DailyOrder } from './employeeProfile.types';
import { tl } from '@app/i18n/literals';

export function employeeCitySummary(employee: Pick<Employee, 'cities' | 'city'>): string {
  const values = getEmployeeCities(employee);
  if (values.length === 0) return EMPTY_DATA_PLACEHOLDER;
  return values.map((value) => cityLabel(value, value)).join('، ');
}

const BADGE_SUCCESS = 'badge-success';
const BADGE_WARNING = 'badge-warning';
const TEXT_DESTRUCTIVE = 'text-destructive';
const TEXT_WARNING = 'text-warning';

export const statusLabels: Record<string, string> = {
  get active() { return tl('نشط'); }, get inactive() { return tl('موقوف'); }, get ended() { return tl('منتهي'); },
};
export const statusStyles: Record<string, string> = {
  active: BADGE_SUCCESS, inactive: BADGE_WARNING, ended: 'badge-urgent',
};

export const advanceStatusLabel: Record<string, string> = {
  get active() { return tl('نشطة'); }, get completed() { return tl('مكتملة'); }, get paused() { return tl('موقوفة'); },
};
export const advanceStatusStyle: Record<string, string> = {
  active: BADGE_WARNING, completed: BADGE_SUCCESS, paused: 'badge-info',
};

export const installmentStatusStyle: Record<string, string> = {
  deducted: BADGE_SUCCESS, pending: BADGE_WARNING, deferred: 'bg-muted text-muted-foreground text-xs font-medium px-2.5 py-0.5 rounded-full',
};
export const installmentStatusLabel: Record<string, string> = {
  get deducted() { return tl('مخصوم'); }, get pending() { return tl('معلّق'); }, get deferred() { return tl('مؤجل'); },
};

export const salaryTypeBadgeClass = (salaryType: string) => (salaryType === 'orders' ? 'badge-info' : BADGE_SUCCESS);
export const salaryTypeLabel = (salaryType: string) => (salaryType === 'orders' ? tl('طلبات') : tl('دوام'));

export function residencyHeaderUrgencyClass(days: number): string {
  if (days < 30) return TEXT_DESTRUCTIVE;
  if (days < 60) return TEXT_WARNING;
  return 'text-success';
}

export function isImageDocument(path?: string | null) {
  const normalized = (path ?? '').toLowerCase();
  return ['.jpg', '.jpeg', '.png', '.webp'].some((ext) => normalized.endsWith(ext));
}

export const MONTH_LABELS: Record<string, string> = {
  get '01'() { return tl('يناير'); }, get '02'() { return tl('فبراير'); }, get '03'() { return tl('مارس'); }, get '04'() { return tl('أبريل'); },
  get '05'() { return tl('مايو'); }, get '06'() { return tl('يونيو'); }, get '07'() { return tl('يوليو'); }, get '08'() { return tl('أغسطس'); },
  get '09'() { return tl('سبتمبر'); }, get '10'() { return tl('أكتوبر'); }, get '11'() { return tl('نوفمبر'); }, get '12'() { return tl('ديسمبر'); },
};

export function monthLabel(ym: string) {
  const [year, month] = ym.split('-');
  return `${MONTH_LABELS[month] || month} ${year}`;
}

export function groupOrdersByMonth(orders: DailyOrder[]): MonthlyOrders[] {
  const map: Record<string, MonthlyOrders> = {};
  for (const o of orders) {
    const month = o.date.slice(0, 7);
    if (!map[month]) {
      map[month] = { month, label: monthLabel(month), total: 0, byApp: [], days: [] };
    }
    map[month].total += o.orders_count;
    map[month].days.push(o);
    const appName = o.apps?.name || o.app_id;
    const existing = map[month].byApp.find(a => a.appName === appName);
    if (existing) {
      existing.count += o.orders_count;
    } else {
      map[month].byApp.push({ appName, color: o.apps?.brand_color || undefined, count: o.orders_count });
    }
  }
  return Object.values(map).sort((a, b) => b.month.localeCompare(a.month));
}

export const NATIONALITIES = [
  'سعودي', 'مصري', 'سوداني', 'يمني', 'سوري', 'أردني', 'فلسطيني', 'لبناني',
  'عراقي', 'باكستاني', 'هندي', 'بنغلاديشي', 'فلبيني', 'إندونيسي', 'نيبالي',
  'سريلانكي', 'إثيوبي', 'إريتري', 'صومالي', 'تشادي', 'نيجيري', 'غاني', 'كيني',
  'أوغندي', 'تنزاني',
];
