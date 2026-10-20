import { useEffect, useCallback, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2 } from 'lucide-react';
import { Label } from '@shared/components/ui/label';
import { Input } from '@shared/components/ui/input';
import { RadioGroup, RadioGroupItem } from '@shared/components/ui/radio-group';
import { Checkbox } from '@shared/components/ui/checkbox';
import { Button } from '@shared/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@shared/components/ui/card';
import { toast } from '@shared/components/ui/sonner';
import { hybridRuleService } from '@services/hybridRuleService';
import { logger } from '@shared/lib/logger';
import type { WorkType } from '@shared/types/shifts';
import { getErrorMessage } from '@services/serviceError';
import { useTranslation } from 'react-i18next';
import { hybridRuleFormSchema, type HybridRuleFormValues } from './hybridRuleForm.schema';
import { useTl } from '@app/i18n/literals';

type Props = {
  appId: string;
  appName: string;
  currentWorkType: WorkType;
  onWorkTypeChange: (workType: WorkType) => Promise<void>;
};

const DEFAULT_MIN_HOURS_FOR_SHIFT = 11;
const DEFAULT_SHIFT_RATE = 150;

const DEFAULT_VALUES: HybridRuleFormValues = {
  workType: 'orders',
  min_hours_for_shift: DEFAULT_MIN_HOURS_FOR_SHIFT,
  shift_rate: DEFAULT_SHIFT_RATE,
  fallback_to_orders: true,
};

export function AppWorkTypeSettings({ appId, appName, currentWorkType, onWorkTypeChange }: Readonly<Props>) {
  const tl = useTl();
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);

  const form = useForm<HybridRuleFormValues>({
    resolver: zodResolver(hybridRuleFormSchema),
    defaultValues: { ...DEFAULT_VALUES, workType: currentWorkType },
    mode: 'onBlur',
  });
  const { control, formState, handleSubmit, reset, setValue } = form;
  const errors = formState.errors;
  const saving = formState.isSubmitting;

  const values = useWatch({ control });
  const workType = values.workType ?? currentWorkType;

  const loadHybridRule = useCallback(async () => {
    setLoading(true);
    try {
      const rule = await hybridRuleService.getByAppId(appId);
      reset({
        workType: currentWorkType,
        min_hours_for_shift: rule?.min_hours_for_shift ?? DEFAULT_MIN_HOURS_FOR_SHIFT,
        shift_rate: rule?.shift_rate ?? DEFAULT_SHIFT_RATE,
        fallback_to_orders: rule?.fallback_to_orders ?? true,
      });
    } catch (error) {
      logger.error('Failed to load hybrid rule', error);
    } finally {
      setLoading(false);
    }
  }, [appId, currentWorkType, reset]);

  useEffect(() => {
    setValue('workType', currentWorkType);
    if (currentWorkType === 'hybrid') {
      loadHybridRule().catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentWorkType]);

  const onSave = handleSubmit(async (submitted) => {
    try {
      await onWorkTypeChange(submitted.workType);

      if (submitted.workType === 'hybrid') {
        await hybridRuleService.upsert({
          app_id: appId,
          min_hours_for_shift: submitted.min_hours_for_shift ?? DEFAULT_MIN_HOURS_FOR_SHIFT,
          shift_rate: submitted.shift_rate ?? DEFAULT_SHIFT_RATE,
          fallback_to_orders: submitted.fallback_to_orders,
        });
      } else {
        // A missing rule is not an error: Supabase deletes zero rows without an error,
        // so anything thrown here is a real failure and surfaces via the catch below.
        await hybridRuleService.delete(appId);
      }

      toast.success(t('settingsSavedSuccessfully'));
    } catch (error) {
      const message = getErrorMessage(error, t('settingsSaveFailed'));
      toast.error(t('errorSaving'), { description: message });
    }
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('workTypeSettingsTitle', { name: appName })}</CardTitle>
        <CardDescription>
          {t('workTypeCalculationDescription')}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="space-y-3">
          <Label>{t('workType')}</Label>
          <RadioGroup value={workType} onValueChange={(v) => setValue('workType', v as WorkType, { shouldDirty: true, shouldValidate: true })}>
            <RadioGroupItem value="orders" className="flex items-center gap-2">
              <span className="block cursor-pointer font-normal">
                <span className="block font-medium">{t('ordersOnly')}</span>
                <span className="block text-xs text-muted-foreground">{t('ordersOnlyDescription')}</span>
              </span>
            </RadioGroupItem>
            <RadioGroupItem value="shift" className="flex items-center gap-2">
              <span className="block cursor-pointer font-normal">
                <span className="block font-medium">{t('shiftsOnly')}</span>
                <span className="block text-xs text-muted-foreground">{t('shiftsOnlyDescription')}</span>
              </span>
            </RadioGroupItem>
            <RadioGroupItem value="hybrid" className="flex items-center gap-2">
              <span className="block cursor-pointer font-normal">
                <span className="block font-medium">{t('hybridWorkType')}</span>
                <span className="block text-xs text-muted-foreground">{t('hybridWorkTypeDescription')}</span>
              </span>
            </RadioGroupItem>
          </RadioGroup>
        </div>

        {workType === 'hybrid' && (
          <div className="space-y-4 border-t pt-4">
            <h4 className="font-medium text-sm">{t('hybridShiftSettings')}</h4>
            {loading ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="animate-spin size-4" />
                {t('loading')}
              </div>
            ) : (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="minHours">{t('minimumShiftHours')}</Label>
                    <Input
                      id="minHours"
                      type="number"
                      step="0.5"
                      min="0"
                      max="24"
                      value={values.min_hours_for_shift ?? ''}
                      onChange={(e) =>
                        setValue('min_hours_for_shift', e.target.value === '' ? undefined : +e.target.value, { shouldDirty: true, shouldValidate: true })
                      }
                      placeholder="11"
                    />
                    {errors.min_hours_for_shift?.message && <p className="text-xs text-destructive">{tl(errors.min_hours_for_shift.message)}</p>}
                    <p className="text-xs text-muted-foreground">
                      {t('minimumShiftHoursHint')}
                    </p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="shiftRate">{t('dailyShiftRate')}</Label>
                    <Input
                      id="shiftRate"
                      type="number"
                      step="0.01"
                      min="0"
                      value={values.shift_rate ?? ''}
                      onChange={(e) =>
                        setValue('shift_rate', e.target.value === '' ? undefined : +e.target.value, { shouldDirty: true, shouldValidate: true })
                      }
                      placeholder="150"
                    />
                    {errors.shift_rate?.message && <p className="text-xs text-destructive">{tl(errors.shift_rate.message)}</p>}
                    <p className="text-xs text-muted-foreground">
                      {t('dailyShiftRateHint')}
                    </p>
                  </div>
                </div>
                <Checkbox
                  id="fallback"
                  className="flex items-center gap-2 cursor-pointer"
                  checked={values.fallback_to_orders ?? true}
                  onCheckedChange={(checked) =>
                    setValue('fallback_to_orders', checked === true, { shouldDirty: true })
                  }
                >
                  <span className="font-normal text-sm">{t('fallbackToOrders')}</span>
                </Checkbox>
              </>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-4">
          <Button onClick={onSave} disabled={saving}>
            {saving && <Loader2 className="animate-spin size-4 me-2" />}
            {t('saveSettings')}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
