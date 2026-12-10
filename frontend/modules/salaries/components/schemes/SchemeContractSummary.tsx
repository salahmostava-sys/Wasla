import { useTranslation } from 'react-i18next';
import type { SchemeContractRule } from '@modules/salaries/types/scheme.ui.types';

export function SchemeContractSummary({ rule, targetOrders }: Readonly<{
  rule: SchemeContractRule;
  targetOrders?: number | null;
}>) {
  const { t } = useTranslation();
  const money = (value: number | undefined) => t('formUiCurrencyAmount', { amount: (value ?? 0).toLocaleString('en-US') });
  const isTargetSalary = 'targetSalary' in rule && typeof rule.targetSalary === 'number';
  const rows = isTargetSalary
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
      ];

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
