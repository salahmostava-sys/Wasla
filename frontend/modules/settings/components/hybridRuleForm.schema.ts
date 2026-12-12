import { z } from 'zod';
import { tl, tlKey } from '@app/i18n/literals';

const NOT_NEGATIVE_MESSAGE = tlKey('يجب ألا يقل عن صفر');

export const hybridRuleFormSchema = z
  .object({
    // shift_hours is a UI-only choice: it saves as work_type 'shift' with apps.track_hours on.
    workType: z.enum(['orders', 'shift', 'shift_hours', 'hybrid']),
    monthly_hours_target: z.number({ error: tlKey('مطلوب') }).max(744, tlKey('الحد الأقصى 744 ساعة')).optional(),
    default_shift_hours: z.number({ error: tlKey('مطلوب') }).max(24, tlKey('الحد الأقصى 24 ساعة')).optional(),
    min_hours_for_shift: z.number({ error: tlKey('مطلوب') }).min(0, NOT_NEGATIVE_MESSAGE).max(24, tlKey('الحد الأقصى 24 ساعة')).optional(),
    shift_rate: z.number({ error: tlKey('مطلوب') }).min(0, NOT_NEGATIVE_MESSAGE).optional(),
    fallback_to_orders: z.boolean(),
  })
  .superRefine((values, ctx) => {
    if (values.workType === 'shift_hours') {
      if (!(values.monthly_hours_target !== undefined && values.monthly_hours_target > 0)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: tl('تارجت الساعات مطلوب'), path: ['monthly_hours_target'] });
      }
      if (values.default_shift_hours !== undefined && !(values.default_shift_hours > 0)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: tl('يجب أن يكون أكبر من صفر'), path: ['default_shift_hours'] });
      }
      return;
    }
    if (values.workType !== 'hybrid') return;
    if (!(values.min_hours_for_shift !== undefined && values.min_hours_for_shift > 0)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: tl('الحد الأدنى لساعات الشيفت مطلوب'), path: ['min_hours_for_shift'] });
    }
    if (!(values.shift_rate !== undefined && values.shift_rate > 0)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: tl('سعر الشيفت اليومي مطلوب'), path: ['shift_rate'] });
    }
  });

export type HybridRuleFormValues = z.infer<typeof hybridRuleFormSchema>;
