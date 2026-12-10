import type { SchemeContractRule } from '@modules/salaries/types/scheme.ui.types';

/** Mirrors the monthly contract formula in the payroll RPC. */
export function calculateSchemeContractPay(rule: SchemeContractRule, orders: number, targetOrders = 0): number {
  if (!Number.isInteger(orders) || orders <= 0) return 0;

  if ('targetSalary' in rule) {
    if (targetOrders <= 0) return 0;
    const difference = orders - targetOrders;
    if (difference >= 0) return Math.round(rule.targetSalary + difference * rule.extraRate);
    const amount = rule.shortfallMode === 'deduct'
      ? rule.targetSalary + difference * (rule.shortfallRate ?? 0)
      : rule.targetSalary * orders / targetOrders;
    return Math.round(Math.max(0, amount));
  }

  const revenue = orders * rule.platformRate;
  const companyShare = rule.shareMode === 'percentage'
    ? revenue * rule.companyShare / 100
    : rule.companyShare;
  return Math.round(Math.max(0, revenue - companyShare));
}
