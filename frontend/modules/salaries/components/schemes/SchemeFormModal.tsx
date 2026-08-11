import { BaseInput } from '@shared/components/ui/base-input';
import { useEffect, useMemo } from 'react';
import { useFieldArray, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Plus, X, Loader2, Package, Calendar } from 'lucide-react';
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
import { schemeFormSchema, type SchemeFormValues } from './schemeForm.schema';
import { EXAMPLE_BAND_TIERS } from './SchemeSnapshotPinPanel';
import { SchemeCurveReview } from './SchemeCurveReview';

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
    schemeType: 'order_based',
    monthlyAmount: 2000,
    tiers: [DEFAULT_TIER],
    hasTarget: false,
    targetOrders: 700,
    targetBonus: 400,
    assignAppId: '',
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

  const form = useForm<SchemeFormValues>({
    resolver: zodResolver(schemeFormSchema),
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
    () => checkSchemeCurve(watchedTiers, hasTarget ? targetOrders ?? null : null, hasTarget ? targetBonus ?? null : null),
    [watchedTiers, hasTarget, targetOrders, targetBonus],
  );

  const onSave = handleSubmit(async (values) => {
    try {
      let schemeId = editing?.id;
      const schemePayload = {
        name: values.name,
        scheme_type: values.schemeType,
        monthly_amount: values.schemeType === 'fixed_monthly' ? (values.monthlyAmount ?? null) : null,
        target_orders: values.schemeType === 'order_based' && values.hasTarget ? (values.targetOrders ?? null) : null,
        target_bonus: values.schemeType === 'order_based' && values.hasTarget ? (values.targetBonus ?? null) : null,
      };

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
            scheme_id: schemeId != null ? schemeId : '0', // NOSONAR
          }))
        );
      }

      if (!editing && values.assignAppId && schemeId) {
        await appService.assignScheme(values.assignAppId, schemeId);
      }

      toast({ title: editing ? 'تم التعديل' : 'تمت الإضافة', description: editing ? 'تم تعديل السكيمة بنجاح' : 'تمت إضافة السكيمة بنجاح' });
      onSuccess();
    } catch (err: unknown) {
      const message = getErrorMessage(err, 'حدث خطأ غير متوقع');
      toast({ title: 'خطأ', description: message, variant: 'destructive' });
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editing ? 'تعديل السكيمة' : 'إضافة سكيمة جديدة'}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <BaseInput
            label="اسم السكيمة *"
            value={name}
            onChange={e => setValue('name', e.target.value, { shouldDirty: true, shouldValidate: true })}
            placeholder="سكيمة هنقر Q2 2025"
            error={errors.name?.message}
          />

          <div className="space-y-2">
            <Label>نوع السكيمة</Label>
            <Select value={schemeType} onValueChange={v => setValue('schemeType', v as SchemeType, { shouldDirty: true, shouldValidate: true })}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="order_based" className="flex items-center gap-1.5"><Package size={12} aria-hidden /> بالطلبات (Order-Based)</SelectItem>
                <SelectItem value="fixed_monthly" className="flex items-center gap-1.5"><Calendar size={12} aria-hidden /> راتب ثابت شهري (Fixed Monthly)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {!editing && (
            <div className="space-y-2">
              <Label>ربط بمنصة (اختياري)</Label>
              <Select value={assignAppId || "none"} onValueChange={v => setValue('assignAppId', v === "none" ? "" : v, { shouldDirty: true })}>
                <SelectTrigger><SelectValue placeholder="اختر المنصة (يمكنك الربط لاحقاً)" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">-- بدون ربط --</SelectItem>
                  {apps.map(a => (
                    <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {schemeType === 'fixed_monthly' && (
            <div className="space-y-2 border border-border rounded-lg p-3 bg-muted/30">
              <Label>الراتب الشهري الكامل (ر.س)</Label>
              <Input
                type="number"
                value={monthlyAmount ?? ''}
                onChange={e => setValue('monthlyAmount', +e.target.value, { shouldDirty: true, shouldValidate: true })}
                placeholder="2100"
              />
              {errors.monthlyAmount?.message && <p className="text-[13px] text-destructive">{errors.monthlyAmount.message}</p>}
              <p className="text-xs text-muted-foreground">
                سيُحسب الراتب الفعلي: (الراتب ÷ 30) × أيام الحضور (present أو late)
              </p>
            </div>
          )}

          {schemeType === 'order_based' && (
            <>
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label>شرائح الأسعار</Label>
                  <div className="flex flex-wrap gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      className="h-7 text-xs"
                      onClick={() => replace(EXAMPLE_BAND_TIERS)}
                    >
                      مثال: 300×3 / 400×4 / 449×5 / ثابت 2500 / +زيادة
                    </Button>
                    <Button size="sm" variant="default" onClick={addTier} className="gap-1 h-7 text-xs">
                      <Plus size={12} /> إضافة شريحة
                    </Button>
                  </div>
                </div>
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  للنموذج الذي وصفته (كل النطاق يُضرب ككتلة واحدة) استخدم «شريحة واحدة» وليس «تراكمي». النطاق 401–449 ثم 450–470 ثابت ثم فوق 470 بسعر زيادي كما في الزر «مثال».
                </p>
                {errors.tiers?.message && <p className="text-[13px] text-destructive">{errors.tiers.message}</p>}
                {fields.map((t, i) => {
                  // `fields` and `watchedTiers` are two subscriptions that can land a
                  // render apart — after remove(i) the watched array is briefly the
                  // shorter one, so indexing it by a still-present field yielded
                  // undefined and the row threw on `tier.tierType`, taking the whole
                  // page down. The field carries the same values, so it stands in for
                  // the one frame they disagree.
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
                            <SelectItem value="per_order_band">شريحة واحدة (الطلبات كلها × السعر)</SelectItem>
                            <SelectItem value="total_multiplier">تراكمي (مجموع نطاقات)</SelectItem>
                            <SelectItem value="fixed_amount">مبلغ ثابت للنطاق</SelectItem>
                            <SelectItem value="base_plus_incremental">أساس + زيادي</SelectItem>
                          </SelectContent>
                        </Select>
                        {fields.length > 1 && (
                          <Button variant="ghost" type="button" aria-label="إزالة الشريحة" onClick={() => remove(i)} className="text-destructive hover:text-destructive/80 p-1"><X size={14} /></Button>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <p className="text-xs text-muted-foreground mb-1">من (طلب)</p>
                          <Input type="number" value={tier.from} onChange={e => updateTier(i, 'from', +e.target.value)} className="h-8 text-sm" />
                          {tierErrors?.from?.message && <p className="text-[11px] text-destructive mt-1">{tierErrors.from.message}</p>}
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground mb-1">إلى (طلب)</p>
                          <Input type="number" value={tier.to} onChange={e => updateTier(i, 'to', +e.target.value)} className="h-8 text-sm" />
                          {tierErrors?.to?.message && <p className="text-[11px] text-destructive mt-1">{tierErrors.to.message}</p>}
                        </div>
                      </div>

                      {(tier.tierType === 'per_order_band' || tier.tierType === 'total_multiplier') && (
                        <div>
                          <p className="text-xs text-muted-foreground mb-1">السعر لكل طلب (ر.س)</p>
                          <Input type="number" step="0.5" value={tier.pricePerOrder} onChange={e => updateTier(i, 'pricePerOrder', +e.target.value)} className="h-8 text-sm" />
                          {tierErrors?.pricePerOrder?.message && <p className="text-[11px] text-destructive mt-1">{tierErrors.pricePerOrder.message}</p>}
                          {tier.tierType === 'per_order_band' ? (
                            <p className="text-xs text-muted-foreground mt-1">
                              يُحسب: <strong className="text-foreground">عدد الطلبات الكلي × هذا السعر</strong> إذا وقع العدد داخل «من–إلى».
                            </p>
                          ) : (
                            <p className="text-xs text-muted-foreground mt-1">
                              <strong className="text-foreground">تراكمي:</strong> يُحسب لكل نطاق على حدة ثم يُجمع.
                            </p>
                          )}
                        </div>
                      )}

                      {tier.tierType === 'fixed_amount' && (
                        <div>
                          <p className="text-xs text-muted-foreground mb-1">المبلغ الثابت (ر.س)</p>
                          <Input type="number" value={tier.pricePerOrder} onChange={e => updateTier(i, 'pricePerOrder', +e.target.value)} className="h-8 text-sm" />
                          {tierErrors?.pricePerOrder?.message && <p className="text-[11px] text-destructive mt-1">{tierErrors.pricePerOrder.message}</p>}
                        </div>
                      )}

                      {tier.tierType === 'base_plus_incremental' && (
                        <div className="grid grid-cols-3 gap-2">
                          <div>
                            <p className="text-xs text-muted-foreground mb-1">المبلغ الأساسي (ر.س)</p>
                            <Input type="number" value={tier.pricePerOrder} onChange={e => updateTier(i, 'pricePerOrder', +e.target.value)} className="h-8 text-sm" />
                            {tierErrors?.pricePerOrder?.message && <p className="text-[11px] text-destructive mt-1">{tierErrors.pricePerOrder.message}</p>}
                          </div>
                          <div>
                            <p className="text-xs text-muted-foreground mb-1">حد البداية الزيادي</p>
                            <Input type="number" value={tier.incrementalThreshold ?? tier.from} onChange={e => updateTier(i, 'incrementalThreshold', +e.target.value)} className="h-8 text-sm" />
                            {tierErrors?.incrementalThreshold?.message && <p className="text-[11px] text-destructive mt-1">{tierErrors.incrementalThreshold.message}</p>}
                          </div>
                          <div>
                            <p className="text-xs text-muted-foreground mb-1">سعر الطلب الزيادي (ر.س)</p>
                            <Input type="number" step="0.5" value={tier.incrementalPrice ?? 0} onChange={e => updateTier(i, 'incrementalPrice', +e.target.value)} className="h-8 text-sm" />
                            {tierErrors?.incrementalPrice?.message && <p className="text-[11px] text-destructive mt-1">{tierErrors.incrementalPrice.message}</p>}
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
                  <Label>مكافأة الهدف (Target Bonus)</Label>
                  <Switch checked={hasTarget} onCheckedChange={(checked) => setValue('hasTarget', checked, { shouldDirty: true, shouldValidate: true })} />
                </div>
                {hasTarget && (
                  <div className="grid grid-cols-2 gap-3">
                    <BaseInput
                      label="عدد الطلبات المستهدف"
                      type="number"
                      value={targetOrders ?? ''}
                      onChange={e => setValue('targetOrders', +e.target.value, { shouldDirty: true, shouldValidate: true })}
                      error={errors.targetOrders?.message}
                    />
                    <BaseInput
                      label="قيمة المكافأة (ر.س)"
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
          <Button variant="outline" onClick={() => onOpenChange(false)}>إلغاء</Button>
          <Button onClick={onSave} disabled={saving}>
            {saving && <Loader2 size={14} className="animate-spin me-1" />}
            {editing ? 'حفظ التعديلات' : 'إضافة السكيمة'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
