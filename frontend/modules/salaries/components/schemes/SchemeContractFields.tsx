import { useState } from 'react';
import { useFormState, useWatch, type UseFormReturn } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { BaseInput } from '@shared/components/ui/base-input';
import { Label } from '@shared/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { calculateHoursContractPay, calculateSchemeContractPay } from '@modules/salaries/lib/schemeContractPay';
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

type Props = {
  form: UseFormReturn<SchemeFormValues>;
  /** Monthly hours target of the linked app, for an hours_target scheme preview. */
  linkedHoursTarget?: number | null;
  defaultHoursTarget?: number;
};

export function SchemeContractFields({ form, linkedHoursTarget = null, defaultHoursTarget = 260 }: Readonly<Props>) {
  const { t } = useTranslation();
  const { control, getValues, setValue } = form;
  const { errors } = useFormState({ control });
  const [previewOrdersInput, setPreviewOrdersInput] = useState('400');
  const [previewHoursInput, setPreviewHoursInput] = useState(String(linkedHoursTarget ?? defaultHoursTarget));
  useWatch({ control, name: CONTRACT_FIELD_NAMES });
  const values = getValues();
  const rule = getSchemeContractRule(values);
  if (!rule) return null;

  if (values.schemeType === 'hours_target' && 'targetSalary' in rule) {
    const hoursRule = { ...rule, shortfallMode: values.shortfallMode ?? 'prorate' };
    const previewTarget = linkedHoursTarget ?? defaultHoursTarget;
    const previewHours = Math.max(0, Number(previewHoursInput) || 0);
    const needsRate = hoursRule.shortfallMode === 'deduct' || hoursRule.shortfallMode === 'hourly';
    return (
      <section className="space-y-4 rounded-xl border border-border p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          {renderAmountField('targetSalary', 'formUiPayrollTarget')}
          {renderAmountField('extraRate', 'formUiPayrollHoursExtraRate')}
        </div>
        <div className="space-y-2">
          <Label>{t('formUiPayrollBelowTarget')}</Label>
          <Select
            value={hoursRule.shortfallMode}
            onValueChange={(value) => setValue('shortfallMode', value as typeof hoursRule.shortfallMode, { shouldDirty: true, shouldValidate: true })}
          >
            <SelectTrigger aria-label={t('formUiPayrollBelowTarget')}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="prorate">{t('formUiPayrollHoursProrate')}</SelectItem>
              <SelectItem value="deduct">{t('formUiPayrollHoursDeduct')}</SelectItem>
              <SelectItem value="hourly">{t('formUiPayrollHoursHourly')}</SelectItem>
              <SelectItem value="none">{t('formUiPayrollHoursNone')}</SelectItem>
            </SelectContent>
          </Select>
          {errors.shortfallMode?.message && <p className="text-[13px] text-destructive">{errors.shortfallMode.message}</p>}
        </div>
        {needsRate && renderAmountField(
          'shortfallRate',
          hoursRule.shortfallMode === 'hourly' ? 'formUiPayrollHoursHourlyRate' : 'formUiPayrollHoursDeduct',
        )}
        <div className="grid items-end gap-3 rounded-lg bg-muted p-3 sm:grid-cols-2">
          <BaseInput
            label={t('formUiPayrollPreviewHours')}
            type="number"
            min="0"
            step="0.5"
            value={previewHoursInput}
            onChange={(event) => setPreviewHoursInput(event.target.value)}
          />
          <div>
            <p className="text-sm text-muted-foreground">{t('formUiPayrollHoursPreview')}</p>
            <output className="block font-mono font-semibold">
              {t('formUiCurrencyAmount', {
                amount: calculateHoursContractPay(hoursRule, previewHours, previewTarget).toLocaleString('en-US'),
              })}
            </output>
          </div>
          <p className="text-xs text-muted-foreground sm:col-span-2">
            {linkedHoursTarget
              ? t('formUiPayrollHoursTargetFromApp', { hours: linkedHoursTarget })
              : t('formUiPayrollHoursTargetDefault', { hours: defaultHoursTarget })}
          </p>
        </div>
      </section>
    );
  }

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
