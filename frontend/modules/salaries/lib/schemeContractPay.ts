import Decimal from 'decimal.js';
import type { SchemeContractRule } from '@modules/salaries/types/scheme.ui.types';

const wholeRiyals = (amount: Decimal) => Decimal.max(0, amount).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();

/** Mirrors the monthly contract formula in the payroll RPC. */
export function calculateSchemeContractPay(rule: SchemeContractRule, orders: number, targetOrders = 0): number {
  if (!Number.isInteger(orders) || orders <= 0) return 0;

  if ('targetSalary' in rule) {
    if (targetOrders <= 0) return 0;
    const difference = orders - targetOrders;
    const salary = new Decimal(rule.targetSalary);
    if (difference >= 0) return wholeRiyals(salary.plus(new Decimal(rule.extraRate).times(difference)));
    const amount = rule.shortfallMode === 'deduct'
      ? salary.plus(new Decimal(rule.shortfallRate ?? 0).times(difference))
      : salary.times(orders).div(targetOrders);
    return wholeRiyals(amount);
  }

  const revenue = new Decimal(rule.platformRate).times(orders);
  const companyShare = rule.shareMode === 'percentage'
    ? revenue.times(rule.companyShare).div(100)
    : rule.companyShare;
  return wholeRiyals(revenue.minus(companyShare));
}
