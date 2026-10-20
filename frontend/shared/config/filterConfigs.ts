import type { FilterConfig } from '@shared/hooks/useAdvancedFilter';
import { tl } from '@app/i18n/literals';

/** فلتر السلف: يُعرَض في صف تحت رؤوس الجدول (تاريخ الصرف فقط — حالة السلف من الأزرار أعلى الجدول) */
export const ADVANCES_FILTERS: FilterConfig[] = [
  {
    key: 'date_range',
    get label() { return tl('تاريخ الصرف'); },
    type: 'date_range',
  },
];

