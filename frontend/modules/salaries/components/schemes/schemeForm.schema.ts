import type { SchemeContractRule } from '@modules/salaries/types/scheme.ui.types';
import { z } from 'zod';
import i18n from '@app/i18n';
import type { TFunction } from 'i18next';

export const createSchemeFormSchema = (t: TFunction) => {
  const NOT_NEGATIVE_MESSAGE = t('formUiNonNegative');

  const tierSchema = z
    .object({
      from: z.number({ error: t('formUiRequired') }).min(0, NOT_NEGATIVE_MESSAGE),
      to: z.number({ error: t('formUiRequired') }),
      pricePerOrder: z
        .number({ error: t('formUiRequired') })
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
      schemeType: z.enum(['order_based', 'fixed_monthly', 'target_salary', 'revenue_share']),
      monthlyAmount: z.number().min(0, NOT_NEGATIVE_MESSAGE).optional(),
      tiers: z.array(tierSchema),
      hasTarget: z.boolean(),
      targetOrders: z.number().min(0, NOT_NEGATIVE_MESSAGE).optional(),
      targetBonus: z.number().min(0, NOT_NEGATIVE_MESSAGE).optional(),
      assignAppId: z.string().optional(),
      targetSalary: z.number().min(0, NOT_NEGATIVE_MESSAGE).optional(),
      extraRate: z.number().min(0, NOT_NEGATIVE_MESSAGE).optional(),
      shortfallMode: z.enum(['prorate', 'deduct']).optional(),
      shortfallRate: z.number().min(0, NOT_NEGATIVE_MESSAGE).optional(),
      platformRate: z.number().min(0, NOT_NEGATIVE_MESSAGE).optional(),
      shareMode: z.enum(['percentage', 'fixed']).optional(),
      companyShare: z.number().min(0, NOT_NEGATIVE_MESSAGE).optional(),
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
      if (values.schemeType === 'order_based' && values.hasTarget) {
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
    })
    .superRefine((values, ctx) => {
      const requireField = (field: keyof typeof values, valid: boolean, key = 'formUiRequired') => {
        if (!valid) ctx.addIssue({ code: 'custom', path: [field], message: t(key) });
      };
      if (values.schemeType === 'target_salary') {
        requireField('targetOrders', Number.isInteger(values.targetOrders) && isPositiveAmount(values.targetOrders), 'formUiTargetOrdersRequired');
        requireField('targetSalary', isPositiveAmount(values.targetSalary), 'formUiMonthlySalaryRequired');
        requireField('extraRate', values.extraRate !== undefined);
        requireField('shortfallMode', Boolean(values.shortfallMode));
        if (values.shortfallMode === 'deduct') requireField('shortfallRate', isPositiveAmount(values.shortfallRate));
      }
      if (values.schemeType === 'revenue_share') {
        requireField('platformRate', isPositiveAmount(values.platformRate));
        requireField('shareMode', Boolean(values.shareMode));
        requireField('companyShare', values.companyShare !== undefined);
        if (values.shareMode === 'percentage' && (values.companyShare ?? 0) > 100) {
          requireField('companyShare', false, 'formUiPayrollPercentRange');
        }
      }
    });
};

export const schemeFormSchema = createSchemeFormSchema(i18n.getFixedT('ar'));

export type SchemeFormValues = z.infer<typeof schemeFormSchema>;

function isPositiveAmount(value: number | undefined): boolean {
  return Boolean(value && value > 0);
}

export function getSchemeContractRule(values: SchemeFormValues): SchemeContractRule | null {
  if (values.schemeType === 'target_salary') {
    return {
      targetSalary: values.targetSalary ?? 0,
      extraRate: values.extraRate ?? 0,
      shortfallMode: values.shortfallMode ?? 'prorate',
      ...(values.shortfallMode === 'deduct' ? { shortfallRate: values.shortfallRate ?? 0 } : {}),
    };
  }
  if (values.schemeType === 'revenue_share') {
    return {
      platformRate: values.platformRate ?? 0,
      shareMode: values.shareMode ?? 'percentage',
      companyShare: values.companyShare ?? 0,
    };
  }
  return null;
}
