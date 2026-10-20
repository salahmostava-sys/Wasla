import { tl } from '@app/i18n/literals';
/** خيارات الشهر لصفحة استهلاك المناديب (عرض RTL). */
export const FUEL_PAGE_MONTHS = [
  { v: '01', get l() { return tl('يناير'); } },
  { v: '02', get l() { return tl('فبراير'); } },
  { v: '03', get l() { return tl('مارس'); } },
  { v: '04', get l() { return tl('أبريل'); } },
  { v: '05', get l() { return tl('مايو'); } },
  { v: '06', get l() { return tl('يونيو'); } },
  { v: '07', get l() { return tl('يوليو'); } },
  { v: '08', get l() { return tl('أغسطس'); } },
  { v: '09', get l() { return tl('سبتمبر'); } },
  { v: '10', get l() { return tl('أكتوبر'); } },
  { v: '11', get l() { return tl('نوفمبر'); } },
  { v: '12', get l() { return tl('ديسمبر'); } },
] as const;
