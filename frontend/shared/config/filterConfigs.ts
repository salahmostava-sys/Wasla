import type { FilterConfig } from '@shared/hooks/useAdvancedFilter';

/** فلتر السلف: يُعرَض في صف تحت رؤوس الجدول (تاريخ الصرف فقط — حالة السلف من الأزرار أعلى الجدول) */
export const ADVANCES_FILTERS: FilterConfig[] = [
  {
    key: 'date_range',
    label: 'تاريخ الصرف',
    type: 'date_range',
  },
];

