import { useState } from 'react';
import { useFormState, useWatch, type UseFormReturn } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { BaseInput } from '@shared/components/ui/base-input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { calculateSchemeContractPay } from '@modules/salaries/lib/schemeContractPay';
import { getSchemeContractRule, type SchemeFormValues } from './schemeForm.schema';

type AmountField = 'targetOrders' | 'targetSalary' | 'extraRate' | 'shortfallRate' | 'platformRate' | 'companyShare';

export function SchemeContractFields({ form }: Readonly<{ form: UseFormReturn<SchemeFormValues> }>) {
  const { t } = useTranslation();
  const { control, getValues, setValue } = form;
  const { errors } = useFormState({ control });
  const [previewOrders, setPreviewOrders] = useState(400);
  useWatch({ control });
  const values = getValues();
  const rule = getSchemeContractRule(values);
  if (!rule) return null;

  function amount(name: AmountField, label: string, step = '0.01') {
    return (
      <BaseInput
        label={t(label)}
        type="number"
        min="0"
        step={step}
        value={values[name] ?? ''}
        error={errors[name]?.message}
        onChange={(event) => setValue(name, event.target.value === '' ? undefined : event.target.valueAsNumber, {
          shouldDirty: true, shouldValidate: true,
        })}
      />
    );
  }

  return (
    <section className="space-y-4 rounded-xl border border-border p-4">
      {'targetSalary' in rule ? (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            {amount('targetOrders', 'formUiTargetOrders', '1')}
            {amount('targetSalary', 'formUiPayrollTarget')}
            {amount('extraRate', 'formUiPayrollExtraRate')}
          </div>
          <Select value={rule.shortfallMode} onValueChange={(value) => setValue('shortfallMode', value as typeof rule.shortfallMode, { shouldDirty: true, shouldValidate: true })}>
            <SelectTrigger aria-label={t('formUiPayrollBelowTarget')}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="prorate">{t('formUiPayrollProrate')}</SelectItem>
              <SelectItem value="deduct">{t('formUiPayrollDeduct')}</SelectItem>
            </SelectContent>
          </Select>
          {rule.shortfallMode === 'deduct' && amount('shortfallRate', 'formUiPayrollDeduct')}
        </>
      ) : (
        <>
          {amount('platformRate', 'formUiPayrollPlatformRate')}
          <Select value={rule.shareMode} onValueChange={(value) => setValue('shareMode', value as typeof rule.shareMode, { shouldDirty: true, shouldValidate: true })}>
            <SelectTrigger aria-label={t('formUiPayrollShareMode')}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="percentage">{t('formUiPayrollPercentage')}</SelectItem>
              <SelectItem value="fixed">{t('formUiPayrollFixedShare')}</SelectItem>
            </SelectContent>
          </Select>
          {amount('companyShare', rule.shareMode === 'percentage' ? 'formUiPayrollPercentage' : 'formUiPayrollFixedShare')}
        </>
      )}
      <div className="grid items-end gap-3 rounded-lg bg-muted p-3 sm:grid-cols-2">
        <BaseInput label={t('formUiPayrollPreviewOrders')} type="number" min="0" step="1"
          value={previewOrders} onChange={(event) => setPreviewOrders(Math.max(0, Math.trunc(event.target.valueAsNumber || 0)))} />
        <div>
          <p className="text-sm text-muted-foreground">{t('formUiPayrollPreview')}</p>
          <output className="block font-mono font-semibold">
            {calculateSchemeContractPay(rule, previewOrders, values.targetOrders).toLocaleString('en-US')} {t('pageUiSar')}
          </output>
        </div>
      </div>
    </section>
  );
}
