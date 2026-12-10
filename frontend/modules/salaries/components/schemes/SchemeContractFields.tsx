import { useState } from 'react';
import { useFormState, useWatch, type UseFormReturn } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { BaseInput } from '@shared/components/ui/base-input';
import { Label } from '@shared/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { calculateSchemeContractPay } from '@modules/salaries/lib/schemeContractPay';
import { getSchemeContractRule, type SchemeFormValues } from './schemeForm.schema';

type AmountField = 'targetOrders' | 'targetSalary' | 'extraRate' | 'shortfallRate' | 'platformRate' | 'companyShare';

const CONTRACT_FIELD_NAMES = [
  'schemeType',
  'targetOrders',
  'targetSalary',
  'extraRate',
  'shortfallMode',
  'shortfallRate',
  'platformRate',
  'shareMode',
  'companyShare',
] as const;

export function SchemeContractFields({ form }: Readonly<{ form: UseFormReturn<SchemeFormValues> }>) {
  const { t } = useTranslation();
  const { control, getValues, setValue } = form;
  const { errors } = useFormState({ control });
  const [previewOrdersInput, setPreviewOrdersInput] = useState('400');
  useWatch({ control, name: CONTRACT_FIELD_NAMES });
  const values = getValues();
  const rule = getSchemeContractRule(values);
  if (!rule) return null;

  const parsedPreviewOrders = previewOrdersInput.trim() === ''
    ? 0
    : Math.max(0, Math.trunc(Number(previewOrdersInput) || 0));

  function renderAmountField(name: AmountField, labelKey: string, step = '0.01') {
    const raw = values[name];
    const displayValue = typeof raw === 'number' && Number.isFinite(raw) ? raw : '';
    return (
      <BaseInput
        label={t(labelKey)}
        type="number"
        min="0"
        step={step}
        value={displayValue}
        error={errors[name]?.message}
        onChange={(event) => {
          const parsed = event.target.valueAsNumber;
          const next = event.target.value === '' || !Number.isFinite(parsed) ? undefined : parsed;
          setValue(name, next, { shouldDirty: true, shouldValidate: true });
        }}
      />
    );
  }

  return (
    <section className="space-y-4 rounded-xl border border-border p-4">
      {'targetSalary' in rule ? (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            {renderAmountField('targetOrders', 'formUiTargetOrders', '1')}
            {renderAmountField('targetSalary', 'formUiPayrollTarget')}
            {renderAmountField('extraRate', 'formUiPayrollExtraRate')}
          </div>
          <div className="space-y-2">
            <Label>{t('formUiPayrollBelowTarget')}</Label>
            <Select
              value={rule.shortfallMode}
              onValueChange={(value) => setValue('shortfallMode', value as typeof rule.shortfallMode, { shouldDirty: true, shouldValidate: true })}
            >
              <SelectTrigger aria-label={t('formUiPayrollBelowTarget')}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="prorate">{t('formUiPayrollProrate')}</SelectItem>
                <SelectItem value="deduct">{t('formUiPayrollDeduct')}</SelectItem>
              </SelectContent>
            </Select>
            {errors.shortfallMode?.message && <p className="text-[13px] text-destructive">{errors.shortfallMode.message}</p>}
          </div>
          {rule.shortfallMode === 'deduct' && renderAmountField('shortfallRate', 'formUiPayrollDeduct')}
        </>
      ) : (
        <>
          {renderAmountField('platformRate', 'formUiPayrollPlatformRate')}
          <div className="space-y-2">
            <Label>{t('formUiPayrollShareMode')}</Label>
            <Select
              value={rule.shareMode}
              onValueChange={(value) => setValue('shareMode', value as typeof rule.shareMode, { shouldDirty: true, shouldValidate: true })}
            >
              <SelectTrigger aria-label={t('formUiPayrollShareMode')}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="percentage">{t('formUiPayrollPercentage')}</SelectItem>
                <SelectItem value="fixed">{t('formUiPayrollFixedShare')}</SelectItem>
              </SelectContent>
            </Select>
            {errors.shareMode?.message && <p className="text-[13px] text-destructive">{errors.shareMode.message}</p>}
          </div>
          {renderAmountField('companyShare', 'formUiPayrollCompanyShare')}
        </>
      )}
      <div className="grid items-end gap-3 rounded-lg bg-muted p-3 sm:grid-cols-2">
        <BaseInput
          label={t('formUiPayrollPreviewOrders')}
          type="number"
          min="0"
          step="1"
          value={previewOrdersInput}
          onChange={(event) => setPreviewOrdersInput(event.target.value)}
        />
        <div>
          <p className="text-sm text-muted-foreground">{t('formUiPayrollPreview')}</p>
          <output className="block font-mono font-semibold">
            {t('formUiCurrencyAmount', {
              amount: calculateSchemeContractPay(rule, parsedPreviewOrders, values.targetOrders).toLocaleString('en-US'),
            })}
          </output>
        </div>
      </div>
    </section>
  );
}
