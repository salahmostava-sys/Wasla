import { z } from 'zod';

const NOT_NEGATIVE_MESSAGE = 'يجب ألا يقل عن صفر';

const tierSchema = z
  .object({
    from: z.number({ invalid_type_error: 'مطلوب' }).min(0, NOT_NEGATIVE_MESSAGE),
    to: z.number({ invalid_type_error: 'مطلوب' }),
    pricePerOrder: z.number({ invalid_type_error: 'مطلوب' }).min(0, NOT_NEGATIVE_MESSAGE),
    tierType: z.enum(['total_multiplier', 'fixed_amount', 'base_plus_incremental', 'per_order_band']),
    incrementalThreshold: z.number().min(0, NOT_NEGATIVE_MESSAGE).optional(),
    incrementalPrice: z.number().min(0, NOT_NEGATIVE_MESSAGE).optional(),
  })
  .refine((tier) => tier.to >= tier.from, {
    message: 'يجب أن تكون "إلى" أكبر من أو تساوي "من"',
    path: ['to'],
  });

export const schemeFormSchema = z
  .object({
    name: z.string().trim().min(1, 'اسم السكيمة مطلوب'),
    schemeType: z.enum(['order_based', 'fixed_monthly']),
    monthlyAmount: z.number().min(0, NOT_NEGATIVE_MESSAGE).optional(),
    tiers: z.array(tierSchema),
    hasTarget: z.boolean(),
    targetOrders: z.number().min(0, NOT_NEGATIVE_MESSAGE).optional(),
    targetBonus: z.number().min(0, NOT_NEGATIVE_MESSAGE).optional(),
    assignAppId: z.string().optional(),
  })
  .superRefine((values, ctx) => {
    if (values.schemeType === 'fixed_monthly' && !(values.monthlyAmount && values.monthlyAmount > 0)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'الراتب الشهري مطلوب', path: ['monthlyAmount'] });
    }
    if (values.schemeType === 'order_based' && values.tiers.length === 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'أضف شريحة واحدة على الأقل', path: ['tiers'] });
    }
    if (values.hasTarget) {
      if (!(values.targetOrders && values.targetOrders > 0)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'عدد الطلبات المستهدف مطلوب', path: ['targetOrders'] });
      }
      if (!(values.targetBonus && values.targetBonus > 0)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'قيمة المكافأة مطلوبة', path: ['targetBonus'] });
      }
    }
  });

export type SchemeFormValues = z.infer<typeof schemeFormSchema>;
