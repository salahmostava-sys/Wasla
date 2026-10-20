import { z } from 'zod';
import { tl, tlKey } from '@app/i18n/literals';

const NOT_NEGATIVE_MESSAGE = tlKey('يجب ألا يقل عن صفر');

export const hybridRuleFormSchema = z
  .object({
    workType: z.enum(['orders', 'shift', 'hybrid']),
    min_hours_for_shift: z.number({ invalid_type_error: tlKey('مطلوب') }).min(0, NOT_NEGATIVE_MESSAGE).max(24, tlKey('الحد الأقصى 24 ساعة')).optional(),
    shift_rate: z.number({ invalid_type_error: tlKey('مطلوب') }).min(0, NOT_NEGATIVE_MESSAGE).optional(),
    fallback_to_orders: z.boolean(),
  })
  .superRefine((values, ctx) => {
    if (values.workType !== 'hybrid') return;
    if (!(values.min_hours_for_shift !== undefined && values.min_hours_for_shift > 0)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: tl('الحد الأدنى لساعات الشيفت مطلوب'), path: ['min_hours_for_shift'] });
    }
    if (!(values.shift_rate !== undefined && values.shift_rate > 0)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: tl('سعر الشيفت اليومي مطلوب'), path: ['shift_rate'] });
    }
  });

export type HybridRuleFormValues = z.infer<typeof hybridRuleFormSchema>;
