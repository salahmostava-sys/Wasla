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
import { appService } from '@services/appService';
import { shiftService } from '@services/shiftService';
import { logger } from '@shared/lib/logger';
import type { WorkType } from '@shared/types/shifts';
import { getErrorMessage } from '@services/serviceError';
import { useTranslation } from 'react-i18next';
import { hybridRuleFormSchema, type HybridRuleFormValues } from './hybridRuleForm.schema';
import { tl as tlNow, useTl } from '@app/i18n/literals';

type Props = {
  appId: string;
  appName: string;
  currentWorkType: WorkType;
  /** Only meaningful for a shift app: it records worked hours against a monthly target. */
  trackHours?: boolean;
  monthlyHoursTarget?: number | null;
  defaultShiftHours?: number | null;
  onWorkTypeChange: (workType: WorkType) => Promise<void>;
  /** Called after the hours settings were written, so the page can refetch the app. */
  onHoursSettingsSaved?: () => void | Promise<void>;
};

type WorkTypeChoice = HybridRuleFormValues['workType'];

const HOURS_OFF = { track_hours: false, monthly_hours_target: null, default_shift_hours: null } as const;

const DEFAULT_MIN_HOURS_FOR_SHIFT = 11;
const DEFAULT_SHIFT_RATE = 150;

const DEFAULT_VALUES: HybridRuleFormValues = {
  workType: 'orders',
  min_hours_for_shift: DEFAULT_MIN_HOURS_FOR_SHIFT,
  shift_rate: DEFAULT_SHIFT_RATE,
  fallback_to_orders: true,
};

function hybridValues(rule: Awaited<ReturnType<typeof hybridRuleService.getByAppId>>) {
  return {
    min_hours_for_shift: rule?.min_hours_for_shift ?? DEFAULT_MIN_HOURS_FOR_SHIFT,
    shift_rate: rule?.shift_rate ?? DEFAULT_SHIFT_RATE,
    fallback_to_orders: rule?.fallback_to_orders ?? true,
  };
}

function workTypeDefaults(currentChoice: WorkTypeChoice, monthlyHoursTarget: Props['monthlyHoursTarget'], defaultShiftHours: Props['defaultShiftHours']) {
  return {
    ...DEFAULT_VALUES,
    workType: currentChoice,
    monthly_hours_target: monthlyHoursTarget ?? undefined,
    default_shift_hours: defaultShiftHours ?? undefined,
  };
}

export function AppWorkTypeSettings({
  appId,
  appName,
  currentWorkType,
  trackHours = false,
  monthlyHoursTarget = null,
  defaultShiftHours = null,
  onWorkTypeChange,
  onHoursSettingsSaved,
}: Readonly<Props>) {
  const tl = useTl();
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);
  const [hybridLoadError, setHybridLoadError] = useState(false);
  const isHoursApp = currentWorkType === 'shift' && trackHours;
  const currentChoice: WorkTypeChoice = isHoursApp ? 'shift_hours' : currentWorkType;

  const form = useForm<HybridRuleFormValues>({
    resolver: zodResolver(hybridRuleFormSchema),
    defaultValues: workTypeDefaults(currentChoice, monthlyHoursTarget, defaultShiftHours),
    mode: 'onBlur',
  });
  const { control, formState, handleSubmit, reset, setValue } = form;
  const errors = formState.errors;
  const saving = formState.isSubmitting;

  const values = useWatch({ control });
  const workType = values.workType ?? currentChoice;

  const loadHybridRule = useCallback(async (isCancelled?: () => boolean) => {
    setLoading(true);
    setHybridLoadError(false);
    try {
      const rule = await hybridRuleService.getByAppId(appId);
      if (isCancelled?.()) return;
      reset({
        workType: currentChoice,
        ...hybridValues(rule),
      });
    } catch (error) {
      if (isCancelled?.()) return;
      setHybridLoadError(true);
      logger.error('Failed to load hybrid rule', error);
      toast.error(tlNow('تعذر تحميل إعدادات النظام المختلط — أعد المحاولة قبل الحفظ'));
    } finally {
      if (!isCancelled?.()) setLoading(false);
    }
  }, [appId, currentChoice, reset]);

  useEffect(() => {
    let cancelled = false;
    setValue('workType', currentChoice);
    setValue('monthly_hours_target', monthlyHoursTarget ?? undefined);
    setValue('default_shift_hours', defaultShiftHours ?? undefined);
    if (currentWorkType === 'hybrid') {
      loadHybridRule(() => cancelled).catch(error => logger.error('Hybrid rule setup failed', error));
    } else {
      setHybridLoadError(false);
    }
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appId, currentChoice, monthlyHoursTarget, defaultShiftHours]);

  const onSave = handleSubmit(async (submitted) => {
    try {
      if (submitted.workType === 'shift_hours') {
        // Recorded day codes (1 = present) would read as 1 worked hour, so an app
        // that already has shifts cannot become an hours app from here.
        if (!isHoursApp && await shiftService.hasAnyForApp(appId)) {
          toast.error(tl('المنصة عليها دوام مسجّل، لا يمكن تحويلها إلى دوام بالساعات'));
          return;
        }
        if (currentWorkType !== 'shift') await onWorkTypeChange('shift');
        await appService.updateHoursSettings(appId, {
          track_hours: true,
          monthly_hours_target: submitted.monthly_hours_target ?? null,
          default_shift_hours: submitted.default_shift_hours ?? null,
        });
        await hybridRuleService.delete(appId);
        await onHoursSettingsSaved?.();
        toast.success(t('settingsSavedSuccessfully'));
        return;
      }

      // Hours tracking is only valid on a shift app, so clear it before the type changes.
      if (isHoursApp) await appService.updateHoursSettings(appId, HOURS_OFF);
      await onWorkTypeChange(submitted.workType);
      if (isHoursApp) await onHoursSettingsSaved?.();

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

  const renderSave = () => (
    <>
      <div className="flex justify-end gap-2 pt-4">
        <Button onClick={onSave} disabled={saving || loading || (workType === 'hybrid' && hybridLoadError)}>
          {saving && <Loader2 className="animate-spin size-4 me-2" />}
          {t('saveSettings')}
        </Button>
      </div>
    </>
  );

  const renderWorkTypeFields = () => (
    <>
      {workType === 'shift_hours' && renderHoursFields()}
      {workType === 'hybrid' && renderHybridFields()}

      {hybridLoadError && workType === 'hybrid' && (
        <div role="alert" className="flex items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          <span>{tl('تعذر تحميل القواعد الحالية. تم تعطيل الحفظ لحماية البيانات.')}</span>
          <Button type="button" variant="outline" size="sm" onClick={() => loadHybridRule()}>
            {tl('إعادة المحاولة')}
          </Button>
        </div>
      )}
    </>
  );

  const renderHybridFields = () => (
    <>
      <div className="space-y-4 border-t pt-4">
        <h4 className="font-medium text-sm">{t('hybridShiftSettings')}</h4>
        {loading ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="animate-spin size-4" />
            {t('loading')}
          </div>
        ) : (
          <>
            {renderHybridRates()}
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
    </>
  );

  const renderHybridRates = () => (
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
    </>
  );

  const renderHoursFields = () => (
    <>
      <div className="space-y-4 border-t pt-4">
        <h4 className="font-medium text-sm">{tl('إعدادات الدوام بالساعات')}</h4>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="monthlyHoursTarget">{tl('تارجت الساعات الشهري')}</Label>
            <Input
              id="monthlyHoursTarget"
              type="number"
              inputMode="decimal"
              step="0.5"
              min="1"
              max="744"
              value={values.monthly_hours_target ?? ''}
              onChange={(e) =>
                setValue('monthly_hours_target', e.target.value === '' ? undefined : +e.target.value, { shouldDirty: true })
              }
              placeholder="260"
              aria-invalid={Boolean(errors.monthly_hours_target)}
            />
            {errors.monthly_hours_target?.message && <p className="text-xs text-destructive">{tl(errors.monthly_hours_target.message)}</p>}
            <p className="text-xs text-muted-foreground">{tl('يصبح الموظف «صالح» عند الوصول لهذا العدد في الشهر')}</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="defaultShiftHours">{tl('ساعات اليوم الافتراضية')}</Label>
            <Input
              id="defaultShiftHours"
              type="number"
              inputMode="decimal"
              step="0.5"
              min="0.5"
              max="24"
              value={values.default_shift_hours ?? ''}
              onChange={(e) =>
                setValue('default_shift_hours', e.target.value === '' ? undefined : +e.target.value, { shouldDirty: true })
              }
              placeholder="10"
              aria-invalid={Boolean(errors.default_shift_hours)}
            />
            {errors.default_shift_hours?.message && <p className="text-xs text-destructive">{tl(errors.default_shift_hours.message)}</p>}
            <p className="text-xs text-muted-foreground">{tl('تُكتب تلقائياً عند اختيار «حاضر» في جدول الدوام')}</p>
          </div>
        </div>
      </div>
    </>
  );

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
          <RadioGroup value={workType} onValueChange={(v) => setValue('workType', v as WorkTypeChoice, { shouldDirty: true, shouldValidate: true })}>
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
            <RadioGroupItem value="shift_hours" className="flex items-center gap-2">
              <span className="block cursor-pointer font-normal">
                <span className="block font-medium">{tl('دوام بالساعات')}</span>
                <span className="block text-xs text-muted-foreground">{tl('تُسجَّل ساعات العمل يومياً، ويُقاس الموظف بتارجت ساعات شهري')}</span>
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

        {renderWorkTypeFields()}

        {renderSave()}
      </CardContent>
    </Card>
  );
}
