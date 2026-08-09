import { z } from 'zod';
import { STATUS_DELIVERED, STATUS_NOT_DELIVERED, type TierRow } from '@modules/employees/types/tier.types';

const tierRowSchema = z.object({
  package_type: z.string().trim().min(1, 'نوع الباقة مطلوب'),
  sim_number: z.string().trim().optional().or(z.literal('')).nullable(),
  employee_id: z.string().optional().or(z.literal('')),
  delivery_status: z.enum([STATUS_DELIVERED, STATUS_NOT_DELIVERED]),
});

export function validateTierRow(row: Partial<TierRow>): string | null {
  const result = tierRowSchema.safeParse(row);
  return result.success ? null : (result.error.issues[0]?.message ?? 'بيانات غير صحيحة');
}
