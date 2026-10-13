import { z } from 'zod';
import i18n from '@app/i18n';
import type { TFunction } from 'i18next';

export const createSchemeFormSchema = (t: TFunction) => {
  const NOT_NEGATIVE_MESSAGE = t('formUiNonNegative');

  const tierSchema = z
    .object({
      from: z.number({ invalid_type_error: t('formUiRequired') }).min(0, NOT_NEGATIVE_MESSAGE),
      to: z.number({ invalid_type_error: t('formUiRequired') }),
      pricePerOrder: z
        .number({ invalid_type_error: t('formUiRequired') })
        .min(0, NOT_NEGATIVE_MESSAGE),
      tierType: z.enum([
        'total_multiplier',
        'fixed_amount',
        'base_plus_incremental',
        'per_order_band',
      ]),
      incrementalThreshold: z.number().min(0, NOT_NEGATIVE_MESSAGE).optional(),
      incrementalPrice: z.number().min(0, NOT_NEGATIVE_MESSAGE).optional(),
    })
    .refine((tier) => tier.to >= tier.from, {
      message: t('formUiTierRangeInvalid'),
      path: ['to'],
    });

  return z
    .object({
      name: z.string().trim().min(1, t('formUiSchemeNameRequired')),
      schemeType: z.enum(['order_based', 'fixed_monthly']),
      monthlyAmount: z.number().min(0, NOT_NEGATIVE_MESSAGE).optional(),
      tiers: z.array(tierSchema),
      hasTarget: z.boolean(),
      targetOrders: z.number().min(0, NOT_NEGATIVE_MESSAGE).optional(),
      targetBonus: z.number().min(0, NOT_NEGATIVE_MESSAGE).optional(),
      assignAppId: z.string().optional(),
    })
    .superRefine((values, ctx) => {
      if (values.schemeType === 'fixed_monthly' && !isPositiveAmount(values.monthlyAmount)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: t('formUiMonthlySalaryRequired'),
          path: ['monthlyAmount'],
        });
      }
      if (values.schemeType === 'order_based' && values.tiers.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: t('formUiTierRequired'),
          path: ['tiers'],
        });
      }
    })
    .superRefine((values, ctx) => {
      if (values.hasTarget) {
        if (!isPositiveAmount(values.targetOrders)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: t('formUiTargetOrdersRequired'),
            path: ['targetOrders'],
          });
        }
        if (!isPositiveAmount(values.targetBonus)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: t('formUiBonusRequired'),
            path: ['targetBonus'],
          });
        }
      }
    });
};

export const schemeFormSchema = createSchemeFormSchema(i18n.getFixedT('ar'));

export type SchemeFormValues = z.infer<typeof schemeFormSchema>;

function isPositiveAmount(value: number | undefined): boolean {
  return Boolean(value && value > 0);
}
