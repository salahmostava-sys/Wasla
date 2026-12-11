import { Trans, useTranslation } from 'react-i18next';
import { BaseInput } from '@shared/components/ui/base-input';
import { useEffect, useMemo } from 'react';
import { useFieldArray, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Plus, Trash2, Loader2, Package, Calendar } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@shared/components/ui/dialog';
import { Label } from '@shared/components/ui/label';
import { Input } from '@shared/components/ui/input';
import { Button } from '@shared/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { Switch } from '@shared/components/ui/switch';
import { useToast } from '@shared/hooks/use-toast';
import { salarySchemeService } from '@services/salarySchemeService';
import { appService } from '@services/appService';
import { getErrorMessage } from '@services/serviceError';
import { Scheme, Tier, SchemeType, AppItem } from '@modules/salaries/types/scheme.ui.types';
import { checkSchemeCurve, toSchemeTierDrafts } from '@modules/salaries/lib/schemeCurveCheck';
import { createSchemeFormSchema, getSchemeContractRule, type SchemeFormValues } from './schemeForm.schema';
import { EXAMPLE_BAND_TIERS } from './SchemeSnapshotPinPanel';
import { SchemeCurveReview } from './SchemeCurveReview';

import { SchemeContractFields } from './SchemeContractFields';

const DEFAULT_TIER: Tier = { from: 1, to: 500, pricePerOrder: 5, tierType: 'total_multiplier' };

interface SchemeFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: Scheme | null;
  initialTiers: Tier[];
  apps: AppItem[];
  onSuccess: () => void;
}

const buildDefaultValues = (editing: Scheme | null, initialTiers: Tier[]): SchemeFormValues => {
  if (editing) {
    return {
      shortfallMode: 'prorate',
      shareMode: 'percentage',
      extraRate: 0,
      ...editing.contract_rule,
      name: editing.name,
      schemeType: editing.scheme_type || 'order_based',
      monthlyAmount: editing.monthly_amount || 2000,
      tiers: initialTiers.length ? initialTiers : [DEFAULT_TIER],
      hasTarget: !!(editing.target_bonus && editing.target_orders),
      targetOrders: editing.target_orders || 700,
      targetBonus: editing.target_bonus || 400,
      assignAppId: '',
    };
  }
  return {
    name: '',
    shortfallMode: 'prorate',
    shareMode: 'percentage',
    extraRate: 0,
    schemeType: 'order_based',
    monthlyAmount: 2000,
    tiers: [DEFAULT_TIER],
    hasTarget: false,
    targetOrders: 700,
    targetBonus: 400,
    assignAppId: '',
  };
};

const isContractScheme = (schemeType?: SchemeType): boolean =>
  schemeType === 'target_salary' || schemeType === 'revenue_share' || schemeType === 'hours_target';

/** Previews of an hours scheme fall back to this target when no app is linked. */
const DEFAULT_PREVIEW_HOURS_TARGET = 260;

const buildSchemePayload = (values: SchemeFormValues, editing: Scheme | null) => {
  const contractRule = getSchemeContractRule(values);
  const touchesContractRule = Boolean(contractRule || editing?.contract_rule || isContractScheme(editing?.scheme_type));
  const needsTargetOrders = values.schemeType === 'target_salary' || (values.schemeType === 'order_based' && values.hasTarget);
  return {
    ...(touchesContractRule ? { contract_rule: contractRule } : {}),
    name: values.name,
    scheme_type: values.schemeType,
    monthly_amount: values.schemeType === 'fixed_monthly' ? (values.monthlyAmount ?? null) : null,
    target_orders: needsTargetOrders ? (values.targetOrders ?? null) : null,
    target_bonus: values.schemeType === 'order_based' && values.hasTarget ? (values.targetBonus ?? null) : null,
  };
};

export function SchemeFormModal({
  open,
  onOpenChange,
  editing,
  initialTiers,
  apps,
  onSuccess,
}: Readonly<SchemeFormModalProps>) {
  const { toast } = useToast();
  const { t: tr, i18n } = useTranslation();

  const form = useForm<SchemeFormValues>({
    resolver: zodResolver(createSchemeFormSchema(tr)),
    defaultValues: buildDefaultValues(editing, initialTiers),
    mode: 'onBlur',
  });
  const { control, formState, handleSubmit, reset, setValue } = form;
  const errors = formState.errors;
  const saving = formState.isSubmitting;

  const { fields, append, remove, replace } = useFieldArray({ control, name: 'tiers' });

  const name = useWatch({ control, name: 'name' });
  const schemeType = useWatch({ control, name: 'schemeType' });
  const monthlyAmount = useWatch({ control, name: 'monthlyAmount' });
  const watchedTiers = useWatch({ control, name: 'tiers' });
  const hasTarget = useWatch({ control, name: 'hasTarget' });
  const targetOrders = useWatch({ control, name: 'targetOrders' });
  const targetBonus = useWatch({ control, name: 'targetBonus' });
  const assignAppId = useWatch({ control, name: 'assignAppId' });

  /** The hours target of the app this scheme is (or is about to be) linked to. */
  const linkedHoursTarget = useMemo(() => {
    const linked = apps.find((a) => a.id === assignAppId) ?? (editing ? apps.find((a) => a.scheme_id === editing.id) : undefined);
    return linked?.monthly_hours_target ?? null;
  }, [apps, assignAppId, editing]);

  useEffect(() => {
    if (open) {
      reset(buildDefaultValues(editing, initialTiers));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing, initialTiers]);

  const addTier = () => append({
    from: (watchedTiers[watchedTiers.length - 1]?.to || 0) + 1,
    to: (watchedTiers[watchedTiers.length - 1]?.to || 0) + 500,
    pricePerOrder: 6,
    tierType: 'per_order_band',
  });

  const updateTier = (index: number, field: keyof Tier, value: number | string) =>
    setValue(`tiers.${index}.${field}`, value as never, { shouldDirty: true, shouldValidate: true });

  // نفس التحويل الذي يُحفظ به، حتى لا تعرض المراجعة منحنى يخالف ما سيُخزَّن.
  const curveReport = useMemo(
    () => checkSchemeCurve(watchedTiers, hasTarget ? targetOrders ?? null : null, hasTarget ? targetBonus ?? null : null, tr),
    [watchedTiers, hasTarget, targetOrders, targetBonus, tr],
  );

  const onSave = handleSubmit(async (values) => {
    try {
      const schemePayload = buildSchemePayload(values, editing);
      let schemeId = editing?.id;

      if (editing) {
        await salarySchemeService.updateScheme(editing.id, schemePayload);
        await salarySchemeService.deleteSchemeTiers(editing.id);
      } else {
        const created = await salarySchemeService.createScheme(schemePayload);
        schemeId = created.id;
      }

      if (schemeId && values.schemeType === 'order_based') {
        await salarySchemeService.insertSchemeTiers(
          toSchemeTierDrafts(values.tiers).map(draft => ({
            ...draft,
            scheme_id: schemeId,
          }))
        );
      }

      if (!editing && values.assignAppId && schemeId) {
        await appService.assignScheme(values.assignAppId, schemeId);
      }

      toast({ title: editing ? tr("formUiSchemeUpdatedTitle") : tr("formUiSchemeAddedTitle"), description: editing ? tr("formUiSchemeUpdated") : tr("formUiSchemeAdded") });
      onSuccess();
    } catch (err: unknown) {
      const message = getErrorMessage(err, tr("formUiUnexpectedError"));
      toast({ title: tr("formUiSchemeError"), description: message, variant: 'destructive' });
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir={i18n.dir()} className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editing ? tr("formUiEditScheme") : tr("formUiNewScheme")}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <BaseInput
            label={tr("formUiSchemeName")}
            value={name}
            onChange={e => setValue('name', e.target.value, { shouldDirty: true, shouldValidate: true })}
            placeholder={tr("formUiSchemeExample")}
            error={errors.name?.message}
          />

          <div className="space-y-2">
            <Label>{tr("formUiSchemeType")}</Label>
            <Select value={schemeType} onValueChange={v => setValue('schemeType', v as SchemeType, { shouldDirty: true, shouldValidate: true })}>
              <SelectTrigger aria-label={tr("formUiSchemeType")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="order_based" className="flex items-center gap-1.5"><Package size={12} aria-hidden /> {tr("formUiOrderBased")}</SelectItem>
                <SelectItem value="fixed_monthly" className="flex items-center gap-1.5"><Calendar size={12} aria-hidden /> {tr("formUiFixedMonthly")}</SelectItem>
                <SelectItem value="target_salary">{tr('formUiPayrollTarget')}</SelectItem>
                <SelectItem value="revenue_share">{tr('formUiPayrollRevenueShare')}</SelectItem>
                <SelectItem value="hours_target">{tr('formUiPayrollHoursTarget')}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {!editing && (
            <div className="space-y-2">
              <Label>{tr("formUiLinkPlatform")}</Label>
              <Select value={assignAppId || "none"} onValueChange={v => setValue('assignAppId', v === "none" ? "" : v, { shouldDirty: true })}>
                <SelectTrigger><SelectValue placeholder={tr("formUiChoosePlatform")} /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{tr("formUiNoLink")}</SelectItem>
                  {apps.map(a => (
                    <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {isContractScheme(schemeType) && (
            <SchemeContractFields
              form={form}
              linkedHoursTarget={linkedHoursTarget}
              defaultHoursTarget={DEFAULT_PREVIEW_HOURS_TARGET}
            />
          )}

          {schemeType === 'fixed_monthly' && (
            <div className="space-y-2 border border-border rounded-lg p-3 bg-muted/30">
              <Label>{tr("formUiFullMonthlySalary")}</Label>
              <Input
                type="number"
                value={monthlyAmount ?? ''}
                onChange={e => setValue('monthlyAmount', +e.target.value, { shouldDirty: true, shouldValidate: true })}
                placeholder="2100"
              />
              {errors.monthlyAmount?.message && <p className="text-[13px] text-destructive">{errors.monthlyAmount.message}</p>}
              <p className="text-xs text-muted-foreground">
                {tr("formUiSalaryFormula")}
              </p>
            </div>
          )}

          {schemeType === 'order_based' && (
            <>
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label>{tr("formUiPriceTiers")}</Label>
                  <div className="flex flex-wrap gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      className="h-auto min-h-7 max-w-full whitespace-normal text-start text-xs"
                      onClick={() => replace(EXAMPLE_BAND_TIERS)}
                    >
                      {tr("formUiExampleTiers")}
                    </Button>
                    <Button size="sm" variant="default" onClick={addTier} className="gap-1 h-7 text-xs">
                      <Plus size={12} /> {tr("formUiAddTier")}
                    </Button>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {tr("formUiTierHint")}
                </p>
                {errors.tiers?.message && <p className="text-[13px] text-destructive">{errors.tiers.message}</p>}
                {fields.map((t, i) => {
                  // `fields` and `watchedTiers` are two subscriptions that can land a
                  // render apart — after remove(i) the watched array is briefly the
                  // shorter one, so indexing it by a still-present field yielded
                  // undefined and the row threw on `tier.tierType`, taking the whole
                  // page down. The field carries the same values, so it stands in for
                  // the one frame they disagree.
                  const tier = watchedTiers[i] ?? t;
                  const tierErrors = errors.tiers?.[i];
                  return (
                    <div key={t.id} className="bg-muted/50 rounded-lg p-3 space-y-2">
                      <div className="flex items-center gap-2">
                        <Select value={tier.tierType} onValueChange={v => updateTier(i, 'tierType', v)}>
                          <SelectTrigger className="h-7 text-xs flex-1">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="per_order_band">{tr("formUiSingleBand")}</SelectItem>
                            <SelectItem value="total_multiplier">{tr("formUiCumulative")}</SelectItem>
                            <SelectItem value="fixed_amount">{tr("formUiFixedBand")}</SelectItem>
                            <SelectItem value="base_plus_incremental">{tr("formUiBaseIncremental")}</SelectItem>
                          </SelectContent>
                        </Select>
                        {fields.length > 1 && (
                          <Button variant="ghost" type="button" aria-label={tr("formUiRemoveTier")} onClick={() => remove(i)} className="text-destructive hover:text-destructive/80 p-1"><Trash2 size={14} /></Button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <p className="text-xs text-muted-foreground mb-1">{tr("formUiFromOrders")}</p>
                          <Input type="number" value={tier.from} onChange={e => updateTier(i, 'from', +e.target.value)} className="h-8 text-sm" />
                          {tierErrors?.from?.message && <p className="text-xs text-destructive mt-1">{tierErrors.from.message}</p>}
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground mb-1">{tr("formUiToOrders")}</p>
                          <Input type="number" value={tier.to} onChange={e => updateTier(i, 'to', +e.target.value)} className="h-8 text-sm" />
                          {tierErrors?.to?.message && <p className="text-xs text-destructive mt-1">{tierErrors.to.message}</p>}
                        </div>
                      </div>

                      {(tier.tierType === 'per_order_band' || tier.tierType === 'total_multiplier') && (
                        <div>
                          <p className="text-xs text-muted-foreground mb-1">{tr("formUiRatePerOrder")}</p>
                          <Input type="number" step="0.5" value={tier.pricePerOrder} onChange={e => updateTier(i, 'pricePerOrder', +e.target.value)} className="h-8 text-sm" />
                          {tierErrors?.pricePerOrder?.message && <p className="text-xs text-destructive mt-1">{tierErrors.pricePerOrder.message}</p>}
                          {tier.tierType === 'per_order_band' ? (
                            <p className="text-xs text-muted-foreground mt-1">
                              <Trans i18nKey="formUiSingleBandFormula" components={{ strong: <strong className="text-foreground" /> }} />
                            </p>
                          ) : (
                            <p className="text-xs text-muted-foreground mt-1">
                              <Trans i18nKey="formUiCumulativeFormula" components={{ strong: <strong className="text-foreground" /> }} />
                            </p>
                          )}
                        </div>
                      )}

                      {tier.tierType === 'fixed_amount' && (
                        <div>
                          <p className="text-xs text-muted-foreground mb-1">{tr("formUiFixedAmount")}</p>
                          <Input type="number" value={tier.pricePerOrder} onChange={e => updateTier(i, 'pricePerOrder', +e.target.value)} className="h-8 text-sm" />
                          {tierErrors?.pricePerOrder?.message && <p className="text-xs text-destructive mt-1">{tierErrors.pricePerOrder.message}</p>}
                        </div>
                      )}

                      {tier.tierType === 'base_plus_incremental' && (
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                          <div>
                            <p className="text-xs text-muted-foreground mb-1">{tr("formUiBaseAmount")}</p>
                            <Input type="number" value={tier.pricePerOrder} onChange={e => updateTier(i, 'pricePerOrder', +e.target.value)} className="h-8 text-sm" />
                            {tierErrors?.pricePerOrder?.message && <p className="text-xs text-destructive mt-1">{tierErrors.pricePerOrder.message}</p>}
                          </div>
                          <div>
                            <p className="text-xs text-muted-foreground mb-1">{tr("formUiIncrementalThreshold")}</p>
                            <Input type="number" value={tier.incrementalThreshold ?? tier.from} onChange={e => updateTier(i, 'incrementalThreshold', +e.target.value)} className="h-8 text-sm" />
                            {tierErrors?.incrementalThreshold?.message && <p className="text-xs text-destructive mt-1">{tierErrors.incrementalThreshold.message}</p>}
                          </div>
                          <div>
                            <p className="text-xs text-muted-foreground mb-1">{tr("formUiIncrementalRate")}</p>
                            <Input type="number" step="0.5" value={tier.incrementalPrice ?? 0} onChange={e => updateTier(i, 'incrementalPrice', +e.target.value)} className="h-8 text-sm" />
                            {tierErrors?.incrementalPrice?.message && <p className="text-xs text-destructive mt-1">{tierErrors.incrementalPrice.message}</p>}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <SchemeCurveReview report={curveReport} />

              <div className="space-y-3 border border-border/50 rounded-lg p-3">
                <div className="flex items-center justify-between">
                  <Label>{tr("formUiTargetBonus")}</Label>
                  <Switch aria-label={tr("formUiTargetBonus")} checked={hasTarget} onCheckedChange={(checked) => setValue('hasTarget', checked, { shouldDirty: true, shouldValidate: true })} />
                </div>
                {hasTarget && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <BaseInput
                      label={tr("formUiTargetOrders")}
                      type="number"
                      value={targetOrders ?? ''}
                      onChange={e => setValue('targetOrders', +e.target.value, { shouldDirty: true, shouldValidate: true })}
                      error={errors.targetOrders?.message}
                    />
                    <BaseInput
                      label={tr("formUiBonusAmount")}
                      type="number"
                      value={targetBonus ?? ''}
                      onChange={e => setValue('targetBonus', +e.target.value, { shouldDirty: true, shouldValidate: true })}
                      error={errors.targetBonus?.message}
                    />
                  </div>
                )}
              </div>
            </>
          )}
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>{tr("formUiCancel")}</Button>
          <Button onClick={onSave} disabled={saving}>
            {saving && <Loader2 size={14} className="animate-spin me-1" />}
            {editing ? tr("formUiSaveChanges") : tr("formUiAddScheme")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
