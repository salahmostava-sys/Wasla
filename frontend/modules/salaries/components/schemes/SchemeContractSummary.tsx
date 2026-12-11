import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { HoursContractRule, SchemeContractRule, SchemeType } from '@modules/salaries/types/scheme.ui.types';

const HOURS_SHORTFALL_LABEL: Record<HoursContractRule['shortfallMode'], string> = {
  prorate: 'formUiPayrollHoursProrate',
  deduct: 'formUiPayrollHoursDeduct',
  hourly: 'formUiPayrollHoursHourlyRate',
  none: 'formUiPayrollHoursNone',
};

function getHoursRows(rule: HoursContractRule, t: TFunction, money: (value: number | undefined) => string): string[][] {
  const usesRate = rule.shortfallMode === 'deduct' || rule.shortfallMode === 'hourly';
  return [
    [t('formUiPayrollTarget'), money(rule.targetSalary)],
    [t('formUiPayrollHoursExtraRate'), money(rule.extraRate)],
    usesRate
      ? [t(HOURS_SHORTFALL_LABEL[rule.shortfallMode]), money(rule.shortfallRate)]
      : [t('formUiPayrollBelowTarget'), t(HOURS_SHORTFALL_LABEL[rule.shortfallMode])],
  ];
}

export function SchemeContractSummary({ rule, targetOrders, schemeType }: Readonly<{
  rule: SchemeContractRule;
  targetOrders?: number | null;
  /** hours_target and target_salary rules share a shape; the type tells them apart. */
  schemeType?: SchemeType;
}>) {
  const { t } = useTranslation();
  const money = (value: number | undefined) => t('formUiCurrencyAmount', { amount: (value ?? 0).toLocaleString('en-US') });
  const isTargetSalary = 'targetSalary' in rule && typeof rule.targetSalary === 'number';
  const hoursRows = schemeType === 'hours_target' && isTargetSalary ? getHoursRows(rule, t, money) : null;
  const rows = hoursRows ?? (isTargetSalary
    ? [
        [t('formUiTargetOrders'), (targetOrders ?? 0).toLocaleString('en-US')],
        [t('formUiPayrollTarget'), money(rule.targetSalary)],
        [t('formUiPayrollExtraRate'), money(rule.extraRate)],
        rule.shortfallMode === 'deduct'
          ? [t('formUiPayrollDeduct'), money(rule.shortfallRate)]
          : [t('formUiPayrollBelowTarget'), t('formUiPayrollProrate')],
      ]
    : [
        [t('formUiPayrollPlatformRate'), money('platformRate' in rule ? rule.platformRate : 0)],
        [t('formUiPayrollCompanyShare'), 'shareMode' in rule && rule.shareMode === 'percentage'
          ? `${rule.companyShare ?? 0}%` : money('companyShare' in rule ? rule.companyShare : 0)],
      ]);

  return (
    <dl className="mb-3 space-y-2 rounded-lg bg-muted p-3 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="flex flex-wrap justify-between gap-2">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
