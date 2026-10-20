import { z } from 'zod';
import { STATUS_DELIVERED, STATUS_NOT_DELIVERED, type TierRow } from '@modules/employees/types/tier.types';
import { tl } from '@app/i18n/literals';

interface TierValidationMessages {
  packageRequired: string;
  invalidData: string;
}

const DEFAULT_MESSAGES: TierValidationMessages = {
  get packageRequired() { return tl('نوع الباقة مطلوب'); },
  get invalidData() { return tl('بيانات غير صحيحة'); },
};

export function validateTierRow(
  row: Partial<TierRow>,
  messages: TierValidationMessages = DEFAULT_MESSAGES,
): string | null {
  const tierRowSchema = z.object({
    package_type: z.string().trim().min(1, messages.packageRequired),
    sim_number: z.string().trim().optional().or(z.literal('')).nullable(),
    employee_id: z.string().optional().or(z.literal('')),
    delivery_status: z.enum([STATUS_DELIVERED, STATUS_NOT_DELIVERED]),
  });
  const validation = tierRowSchema.safeParse(row);
  return validation.success ? null : (validation.error.issues[0]?.message ?? messages.invalidData);
}
