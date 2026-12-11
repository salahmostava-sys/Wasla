import Decimal from 'decimal.js';
import type { HoursContractRule, SchemeContractRule } from '@modules/salaries/types/scheme.ui.types';

type TargetRule = Extract<SchemeContractRule, { targetSalary: number }>;
type RevenueRule = Exclude<SchemeContractRule, TargetRule>;

const wholeRiyals = (amount: Decimal) => Decimal.max(0, amount).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();
const isFinitePositive = (value: number | undefined): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;
const isFiniteNonNegative = (value: number | undefined): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

function calculateTargetSalaryPay(rule: TargetRule, orders: number, targetOrders: number): number {
  if (!Number.isInteger(targetOrders) || targetOrders <= 0) return 0;
  if (!isFinitePositive(rule.targetSalary) || !isFiniteNonNegative(rule.extraRate)) return 0;
  const difference = orders - targetOrders;
  const salary = new Decimal(rule.targetSalary);
  if (difference >= 0) return wholeRiyals(salary.plus(new Decimal(rule.extraRate).times(difference)));
  if (rule.shortfallMode === 'deduct') {
    return isFinitePositive(rule.shortfallRate)
      ? wholeRiyals(salary.plus(new Decimal(rule.shortfallRate).times(difference)))
      : 0;
  }
  return wholeRiyals(salary.times(orders).div(targetOrders));
}

function calculateRevenueSharePay(rule: RevenueRule, orders: number): number {
  if (!isFinitePositive(rule.platformRate) || !isFiniteNonNegative(rule.companyShare)) return 0;
  if (rule.shareMode === 'percentage' && rule.companyShare > 100) return 0;
  const revenue = new Decimal(rule.platformRate).times(orders);
  const companyShare = rule.shareMode === 'percentage'
    ? revenue.times(rule.companyShare).div(100)
    : rule.companyShare;
  return wholeRiyals(revenue.minus(companyShare));
}

/** Mirrors the monthly contract formula in the payroll RPC. */
export function calculateSchemeContractPay(rule: SchemeContractRule, orders: number, targetOrders = 0): number {
  if (!Number.isInteger(orders) || orders <= 0) return 0;
  return 'targetSalary' in rule
    ? calculateTargetSalaryPay(rule, orders, targetOrders)
    : calculateRevenueSharePay(rule, orders);
}

/**
 * Mirrors private.calculate_hours_contract_pay: the month's worked hours against
 * the app's monthly hours target. Hours may be fractional (9.5 h days).
 */
export function calculateHoursContractPay(rule: HoursContractRule, hours: number, targetHours: number): number {
  if (!isFinitePositive(hours) || !isFinitePositive(targetHours)) return 0;
  if (!isFinitePositive(rule.targetSalary) || !isFiniteNonNegative(rule.extraRate)) return 0;
  const salary = new Decimal(rule.targetSalary);
  const difference = new Decimal(hours).minus(targetHours);
  if (difference.gte(0)) return wholeRiyals(salary.plus(new Decimal(rule.extraRate).times(difference)));
  switch (rule.shortfallMode) {
    case 'prorate':
      return wholeRiyals(salary.times(hours).div(targetHours));
    case 'deduct':
      return isFinitePositive(rule.shortfallRate)
        ? wholeRiyals(salary.plus(new Decimal(rule.shortfallRate).times(difference)))
        : 0;
    case 'hourly':
      return isFinitePositive(rule.shortfallRate)
        ? wholeRiyals(new Decimal(rule.shortfallRate).times(hours))
        : 0;
    default:
      return 0;
  }
}
