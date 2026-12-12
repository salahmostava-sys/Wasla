import type { SchemeContractRule } from '@modules/salaries/types/scheme.ui.types';
import { z } from 'zod';
import i18n from '@app/i18n';
import type { TFunction } from 'i18next';

const finiteNumberOrUndefined = (value: number | undefined): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;

const isPositiveAmount = (value: number | undefined): boolean =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

const isNonNegativeAmount = (value: number | undefined): boolean =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

type AddIssueFn = (path: (string | number)[], messageKey: string) => void;

interface TierValues {
  from: number;
  to: number;
  pricePerOrder: number;
  incrementalThreshold?: number;
  incrementalPrice?: number;
}

interface ValidatableSchemeValues {
  schemeType: 'order_based' | 'fixed_monthly' | 'target_salary' | 'revenue_share' | 'hours_target';
  monthlyAmount?: number;
  tiers: TierValues[];
  hasTarget: boolean;
  targetOrders?: number;
  targetBonus?: number;
  targetSalary?: number;
  extraRate?: number;
  shortfallMode?: 'prorate' | 'deduct' | 'hourly' | 'none';
  shortfallRate?: number;
  platformRate?: number;
  shareMode?: 'percentage' | 'fixed';
  companyShare?: number;
}

function validateTier(tier: TierValues, index: number, addIssue: AddIssueFn): void {
  if (!isNonNegativeAmount(tier.from)) addIssue(['tiers', index, 'from'], 'formUiNonNegative');
  if (!isNonNegativeAmount(tier.pricePerOrder)) addIssue(['tiers', index, 'pricePerOrder'], 'formUiNonNegative');
  if (tier.to < tier.from) addIssue(['tiers', index, 'to'], 'formUiTierRangeInvalid');
  if (tier.incrementalThreshold !== undefined && !isNonNegativeAmount(tier.incrementalThreshold)) {
    addIssue(['tiers', index, 'incrementalThreshold'], 'formUiNonNegative');
  }
  if (tier.incrementalPrice !== undefined && !isNonNegativeAmount(tier.incrementalPrice)) {
    addIssue(['tiers', index, 'incrementalPrice'], 'formUiNonNegative');
  }
}

function validateOrderBasedScheme(values: ValidatableSchemeValues, addIssue: AddIssueFn): void {
  if (values.tiers.length === 0) addIssue(['tiers'], 'formUiTierRequired');
  values.tiers.forEach((tier, index) => validateTier(tier, index, addIssue));
  if (!values.hasTarget) return;
  if (!isPositiveAmount(values.targetOrders)) addIssue(['targetOrders'], 'formUiTargetOrdersRequired');
  if (!isPositiveAmount(values.targetBonus)) addIssue(['targetBonus'], 'formUiBonusRequired');
}

function validateTargetSalaryScheme(values: ValidatableSchemeValues, addIssue: AddIssueFn): void {
  if (!Number.isInteger(values.targetOrders) || !isPositiveAmount(values.targetOrders)) {
    addIssue(['targetOrders'], 'formUiTargetOrdersRequired');
  }
  if (!isPositiveAmount(values.targetSalary)) addIssue(['targetSalary'], 'formUiMonthlySalaryRequired');
  if (!isNonNegativeAmount(values.extraRate)) {
    addIssue(['extraRate'], values.extraRate === undefined ? 'formUiRequired' : 'formUiNonNegative');
  }
  if (values.shortfallMode !== 'prorate' && values.shortfallMode !== 'deduct') {
    addIssue(['shortfallMode'], 'formUiRequired');
  }
  if (values.shortfallMode === 'deduct' && !isPositiveAmount(values.shortfallRate)) {
    addIssue(['shortfallRate'], 'formUiRequired');
  }
}

/** The hours target itself lives on the app (monthly_hours_target), not on the scheme. */
function validateHoursTargetScheme(values: ValidatableSchemeValues, addIssue: AddIssueFn): void {
  if (!isPositiveAmount(values.targetSalary)) addIssue(['targetSalary'], 'formUiMonthlySalaryRequired');
  if (!isNonNegativeAmount(values.extraRate)) {
    addIssue(['extraRate'], values.extraRate === undefined ? 'formUiRequired' : 'formUiNonNegative');
  }
  if (!values.shortfallMode) addIssue(['shortfallMode'], 'formUiRequired');
  if ((values.shortfallMode === 'deduct' || values.shortfallMode === 'hourly') && !isPositiveAmount(values.shortfallRate)) {
    addIssue(['shortfallRate'], 'formUiRequired');
  }
}

function validateRevenueShareScheme(values: ValidatableSchemeValues, addIssue: AddIssueFn): void {
  if (!isPositiveAmount(values.platformRate)) addIssue(['platformRate'], 'formUiRequired');
  if (!values.shareMode) addIssue(['shareMode'], 'formUiRequired');
  if (!isNonNegativeAmount(values.companyShare)) {
    addIssue(['companyShare'], values.companyShare === undefined ? 'formUiRequired' : 'formUiNonNegative');
    return;
  }
  if (values.shareMode === 'percentage' && (values.companyShare ?? 0) > 100) {
    addIssue(['companyShare'], 'formUiPayrollPercentRange');
  }
}

export const createSchemeFormSchema = (t: TFunction) => {
  const REQUIRED_MESSAGE = t('formUiRequired');
  const optionalNumber = z.number({ error: REQUIRED_MESSAGE }).optional();

  const tierShapeSchema = z.object({
    from: z.number({ error: REQUIRED_MESSAGE }),
    to: z.number({ error: REQUIRED_MESSAGE }),
    pricePerOrder: z.number({ error: REQUIRED_MESSAGE }),
    tierType: z.enum([
      'total_multiplier',
      'fixed_amount',
      'base_plus_incremental',
      'per_order_band',
    ]),
    incrementalThreshold: optionalNumber,
    incrementalPrice: optionalNumber,
  });

  return z
    .object({
      name: z.string().trim().min(1, t('formUiSchemeNameRequired')),
      schemeType: z.enum(['order_based', 'fixed_monthly', 'target_salary', 'revenue_share', 'hours_target']),
      monthlyAmount: optionalNumber,
      tiers: z.array(tierShapeSchema),
      hasTarget: z.boolean(),
      targetOrders: optionalNumber,
      targetBonus: optionalNumber,
      assignAppId: z.string().optional(),
      targetSalary: optionalNumber,
      extraRate: optionalNumber,
      shortfallMode: z.enum(['prorate', 'deduct', 'hourly', 'none']).optional(),
      shortfallRate: optionalNumber,
      platformRate: optionalNumber,
      shareMode: z.enum(['percentage', 'fixed']).optional(),
      companyShare: optionalNumber,
    })
    .superRefine((values, ctx) => {
      const addIssue: AddIssueFn = (path, messageKey) => {
        ctx.addIssue({ code: 'custom', path, message: t(messageKey) });
      };
      if (values.schemeType === 'fixed_monthly') {
        if (!isPositiveAmount(values.monthlyAmount)) addIssue(['monthlyAmount'], 'formUiMonthlySalaryRequired');
      } else if (values.schemeType === 'order_based') {
        validateOrderBasedScheme(values, addIssue);
      } else if (values.schemeType === 'target_salary') {
        validateTargetSalaryScheme(values, addIssue);
      } else if (values.schemeType === 'hours_target') {
        validateHoursTargetScheme(values, addIssue);
      } else {
        validateRevenueShareScheme(values, addIssue);
      }
    });
};

export const schemeFormSchema = createSchemeFormSchema(i18n.getFixedT('ar'));

export type SchemeFormValues = z.infer<typeof schemeFormSchema>;

export function getSchemeContractRule(values: SchemeFormValues): SchemeContractRule | null {
  if (values.schemeType === 'hours_target') {
    const shortfallMode = values.shortfallMode ?? 'prorate';
    const shortfallRate = finiteNumberOrUndefined(values.shortfallRate);
    const needsRate = shortfallMode === 'deduct' || shortfallMode === 'hourly';
    return {
      targetSalary: finiteNumberOrUndefined(values.targetSalary) ?? 0,
      extraRate: finiteNumberOrUndefined(values.extraRate) ?? 0,
      shortfallMode,
      ...(needsRate && shortfallRate !== undefined ? { shortfallRate } : {}),
    };
  }
  if (values.schemeType === 'target_salary') {
    const shortfallMode = values.shortfallMode === 'deduct' ? 'deduct' : 'prorate';
    const shortfallRate = finiteNumberOrUndefined(values.shortfallRate);
    return {
      targetSalary: finiteNumberOrUndefined(values.targetSalary) ?? 0,
      extraRate: finiteNumberOrUndefined(values.extraRate) ?? 0,
      shortfallMode,
      ...(shortfallMode === 'deduct' && shortfallRate !== undefined ? { shortfallRate } : {}),
    };
  }
  if (values.schemeType === 'revenue_share') {
    return {
      platformRate: finiteNumberOrUndefined(values.platformRate) ?? 0,
      shareMode: values.shareMode ?? 'percentage',
      companyShare: finiteNumberOrUndefined(values.companyShare) ?? 0,
    };
  }
  return null;
}
