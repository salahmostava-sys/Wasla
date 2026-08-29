import { employeeTierService } from '@services/employeeTierService';

export type Employee = {
  id: string;
  name: string;
  sponsorship_status: string | null;
  status?: string | null;
};
export type AppRow = { id: string; name: string; brand_color: string; text_color: string; };
export type TierRow = {
  id: string;
  sim_number: string | null;
  employee_id: string;
  package_type: string;
  renewal_date: string;
  delivery_status: string;
  app_ids: string[];
  notes: string | null;
  created_at: string;
};
export type TierSortField = keyof TierRow | 'employee_name';
export type SortDir = 'asc' | 'desc' | null;
export type TierCreatePayload = Parameters<typeof employeeTierService.createTier>[0];
export interface AbscondedTierAlert {
  name: string;
  simNumber: string;
  vehiclePlate: string;
  tierIds: string[];
  employeeId: string;
}

export const STATUS_DELIVERED = 'delivered';
export const STATUS_NOT_DELIVERED = 'not_delivered';

export const statusLabel = (s: string, locale: string = 'ar') => {
  const isArabic = locale.toLocaleLowerCase('en-US').startsWith('ar');
  if (s === STATUS_DELIVERED) return isArabic ? 'مسلّمة' : 'Delivered';
  return isArabic ? 'غير مسلّمة' : 'Not delivered';
};

const _statusCls = (s: string) =>
  s === STATUS_DELIVERED
    ? 'bg-success/10 text-success border border-success/20'
    : 'bg-muted text-muted-foreground border border-border';
