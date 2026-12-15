import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { DestructiveConfirmDialog } from '@shared/components/DestructiveConfirmDialog';
import { useForm, useWatch, type FieldPath, type FieldPathValue } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Building2, Loader2, Edit, Plus, Save, Trash2, X } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@shared/components/ui/dialog';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { useToast } from '@shared/hooks/use-toast';
import { useCommercialRecords } from '@shared/hooks/useCommercialRecords';
import {
  commercialRecordService,
  type CommercialRecordInput,
  type CommercialRecordItem,
} from '@services/commercialRecordService';
import { getErrorMessage } from '@services/serviceError';
import { fmtNum } from '@shared/lib/utils';
import { F } from '@modules/employees/components/add-modal/AddEmployeeComponents';
import {
  commercialRecordFormSchema,
  emptyCommercialRecordFormValues,
  type CommercialRecordFormValues,
} from './commercialRecord.schema';
import { TableStatusPanel } from '@shared/components/ui/table-status-panel';
import { tl, useTl } from '@app/i18n/literals';

type CommercialRecordsManagerProps = {
  open: boolean;
  onClose: () => void;
};

const RESIDENCY_RENEWAL_MINIMUM_MONTHS = 3;

const moneyFormatter = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 2,
});

const parseOptionalMoney = (value: string | undefined) => {
  const normalizedValue = (value ?? '').trim().replaceAll(',', '');
  return normalizedValue ? Number(normalizedValue) : null;
};

const toCommercialRecordInput = (form: CommercialRecordFormValues): CommercialRecordInput => ({
  name: form.name,
  registration_number: form.registrationNumber,
  residency_renewal_monthly_cost: parseOptionalMoney(form.residencyRenewalMonthlyCost),
  residency_renewal_cost_period: form.residencyRenewalCostPeriod,
});

const toCommercialRecordForm = (record: CommercialRecordItem): CommercialRecordFormValues => ({
  name: record.name,
  registrationNumber: record.registration_number ?? '',
  residencyRenewalMonthlyCost: record.residency_renewal_monthly_cost?.toString() ?? '',
  residencyRenewalCostPeriod: record.residency_renewal_cost_period,
});

const formatOptionalMoney = (value: number | null) =>
  value === null ? tl('غير محدد') : tl('{{value}} ر.س', { value: moneyFormatter.format(value) });

const getRenewalCostPerEmployee = (record: CommercialRecordItem) => {
  if (record.residency_renewal_monthly_cost === null) return null;
  return record.residency_renewal_cost_period === 'yearly'
    ? record.residency_renewal_monthly_cost
    : record.residency_renewal_monthly_cost * RESIDENCY_RENEWAL_MINIMUM_MONTHS;
};

const calculateMinimumRenewalTotal = (record: CommercialRecordItem) => {
  const costPerEmployee = getRenewalCostPerEmployee(record);
  return costPerEmployee === null ? null : costPerEmployee * record.usage_count;
};

const calculateMinimumRenewalCostPerEmployee = (record: CommercialRecordItem) =>
  getRenewalCostPerEmployee(record);

const renewalPeriodLabel = (period: CommercialRecordItem['residency_renewal_cost_period']) =>
  period === 'yearly' ? tl('سنوي') : tl('شهري');

export function CommercialRecordsManager({
  open,
  onClose,
}: Readonly<CommercialRecordsManagerProps>) {
  const tl = useTl();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { records, isLoading, tableAvailable, refetch } = useCommercialRecords();
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const { t } = useTranslation();

  const createForm = useForm<CommercialRecordFormValues>({
    resolver: zodResolver(commercialRecordFormSchema),
    defaultValues: emptyCommercialRecordFormValues,
    mode: 'onBlur',
  });
  const draftForm = useWatch({ control: createForm.control });
  const createErrors = createForm.formState.errors;
  const setDraftField = <K extends FieldPath<CommercialRecordFormValues>>(key: K, value: FieldPathValue<CommercialRecordFormValues, K>) =>
    createForm.setValue(key, value, { shouldDirty: true, shouldValidate: true });

  const editForm = useForm<CommercialRecordFormValues>({
    resolver: zodResolver(commercialRecordFormSchema),
    defaultValues: emptyCommercialRecordFormValues,
    mode: 'onBlur',
  });
  const editingForm = useWatch({ control: editForm.control });
  const editErrors = editForm.formState.errors;
  const setEditField = <K extends FieldPath<CommercialRecordFormValues>>(key: K, value: FieldPathValue<CommercialRecordFormValues, K>) =>
    editForm.setValue(key, value, { shouldDirty: true, shouldValidate: true });

  const managedRecords = useMemo(
    () => records.filter((record) => record.source === 'managed'),
    [records],
  );
  const unmanagedRecords = useMemo(
    () => records.filter((record) => record.source !== 'managed'),
    [records],
  );

  const refreshRecords = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['commercial-records'] }),
      queryClient.invalidateQueries({ queryKey: ['employees'] }),
    ]);
    await refetch();
  };

  const handleCreate = createForm.handleSubmit(async (values) => {
    setBusyAction('create');
    try {
      await commercialRecordService.createRecord(toCommercialRecordInput(values));
      createForm.reset(emptyCommercialRecordFormValues);
      await refreshRecords();
      toast({ title: tl('تمت إضافة السجل التجاري'), description: values.name.trim() });
    } catch (error) {
      toast({
        title: tl('تعذر إضافة السجل التجاري'),
        description: getErrorMessage(error),
        variant: 'destructive',
      });
    } finally {
      setBusyAction(null);
    }
  });

  const handleSaveEdit = editForm.handleSubmit(async (values) => {
    if (!editingId) return;
    const current = managedRecords.find((record) => record.id === editingId);
    if (!current) return;

    setBusyAction(`update:${editingId}`);
    try {
      await commercialRecordService.updateRecord(
        editingId,
        toCommercialRecordInput(values),
        toCommercialRecordInput(toCommercialRecordForm(current)),
      );
      setEditingId(null);
      editForm.reset(emptyCommercialRecordFormValues);
      await refreshRecords();
      toast({ title: tl('تم تحديث السجل التجاري'), description: values.name.trim() });
    } catch (error) {
      toast({
        title: tl('تعذر تحديث السجل التجاري'),
        description: getErrorMessage(error),
        variant: 'destructive',
      });
    } finally {
      setBusyAction(null);
    }
  });

  const startEdit = (record: CommercialRecordItem) => {
    if (!record.id) return;
    setEditingId(record.id);
    editForm.reset(toCommercialRecordForm(record));
  };

  const cancelEdit = () => {
    setEditingId(null);
    editForm.reset(emptyCommercialRecordFormValues);
  };

  const handleDelete = async (recordId: string, recordName: string) => {
    setBusyAction(`delete:${recordId}`);
    try {
      await commercialRecordService.deleteRecord(recordId);
      await refreshRecords();
      toast({
        title: tl('تم حذف السجل التجاري من القائمة'),
        description: tl('بقي ربط الموظفين الحاليين على القيمة النصية: {{recordName}}', { recordName }),
      });
    } catch (error) {
      toast({
        title: tl('تعذر حذف السجل التجاري'),
        description: getErrorMessage(error),
        variant: 'destructive',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget || busyAction !== null) return;
    try {
      await handleDelete(deleteTarget.id, deleteTarget.name);
    } finally {
      setDeleteTarget(null);
    }
  };

  const canMutate = tableAvailable && busyAction === null;
  const deletePending = deleteTarget !== null && busyAction === `delete:${deleteTarget.id}`;

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !nextOpen && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-6xl overflow-hidden">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Building2 size={18} className="text-primary" />
            {tl('إدارة السجلات التجارية')}
          </DialogTitle>
          <DialogDescription className="sr-only">
            {tl('إضافة وتعديل وحذف السجلات التجارية')}
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[calc(90vh-5rem)] space-y-4 overflow-y-auto pe-1">
          {!tableAvailable && (
            <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
              {tl('إدارة الإضافة والتعديل والحذف تحتاج تطبيق migration السجلات التجارية على قاعدة البيانات.')}
            </div>
          )}

          <div className="rounded-lg border border-border/70 bg-muted/25 p-4">
            <div className="grid gap-3 lg:grid-cols-[1.35fr_1fr_1fr_0.8fr_auto] lg:items-end">
              <F label={tl('اسم السجل التجاري')} htmlFor="commercial-record-name" required error={createErrors.name?.message}>
                <Input
                  id="commercial-record-name"
                  value={draftForm.name ?? ''}
                  onChange={(event) => setDraftField('name', event.target.value)}
                  placeholder={tl('مثال: سجل الزراعي')}
                  disabled={!tableAvailable || busyAction === 'create'}
                />
              </F>
              <F label={tl('رقم السجل')} htmlFor="commercial-record-number" error={createErrors.registrationNumber?.message}>
                <Input
                  id="commercial-record-number"
                  value={draftForm.registrationNumber ?? ''}
                  onChange={(event) => setDraftField('registrationNumber', event.target.value)}
                  placeholder="7000000000"
                  disabled={!tableAvailable || busyAction === 'create'}
                  dir="ltr"
                  className="data-table-numeric"
                />
              </F>
              <F label={tl('تكلفة التجديد للفرد')} htmlFor="commercial-record-cost" error={createErrors.residencyRenewalMonthlyCost?.message}>
                <Input
                  id="commercial-record-cost"
                  value={draftForm.residencyRenewalMonthlyCost ?? ''}
                  onChange={(event) => setDraftField('residencyRenewalMonthlyCost', event.target.value)}
                  placeholder={tl('مثال: 800')}
                  disabled={!tableAvailable || busyAction === 'create'}
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  type="number"
                  dir="ltr"
                  className="data-table-numeric"
                />
              </F>
              <F label={tl('دورية التكلفة')} htmlFor="commercial-record-period">
                <Select
                  value={draftForm.residencyRenewalCostPeriod}
                  onValueChange={(value) => setDraftField('residencyRenewalCostPeriod', value === 'yearly' ? 'yearly' : 'monthly')}
                  disabled={!tableAvailable || busyAction === 'create'}
                >
                  <SelectTrigger id="commercial-record-period">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="monthly">{tl('شهري')}</SelectItem>
                    <SelectItem value="yearly">{tl('سنوي')}</SelectItem>
                  </SelectContent>
                </Select>
              </F>
              <Button
                type="button"
                className="h-10 gap-2"
                onClick={handleCreate}
                disabled={!tableAvailable || busyAction === 'create'}
              >
                {busyAction === 'create' ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                {tl('إضافة سجل')}
              </Button>
            </div>
            <p className="mt-3 border-t border-border/50 pt-3 text-xs text-muted-foreground">
              {tl('للشركات يمكن إدخال التكلفة الشهرية ليحسب النظام أقل تجديد على 3 شهور. للمؤسسات الفردية استخدم الدورية السنوية حتى تظهر تكلفة التنبيه كتكلفة سنة واحدة.')}
            </p>
          </div>

          <div className="overflow-hidden rounded-lg border border-border/70 bg-background">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-muted/20 px-4 py-3">
              <div>
                <h3 className="text-sm font-semibold text-foreground">{tl('السجلات المُدارة')}</h3>
                <p className="text-xs text-muted-foreground">{tl('التكلفة الفعلية في التنبيهات تُحسب حسب مدة انتهاء إقامة كل موظف.')}</p>
              </div>
              <div className="flex items-center gap-3 text-xs text-muted-foreground">
                <span className="data-table-numeric">{tl('{{managedRecordsCount}} سجل', { managedRecordsCount: fmtNum(managedRecords.length) })}</span>
                <span className="data-table-numeric">{tl('{{value}} موظف', { value: fmtNum(managedRecords.reduce((sum, record) => sum + record.usage_count, 0)) })}</span>
              </div>
            </div>

            {isLoading && (
              <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
                <Loader2 size={16} className="animate-spin" />
                {tl('جاري تحميل السجلات التجارية…')}
              </div>
            )}
            {!isLoading && managedRecords.length === 0 && (
              <TableStatusPanel status="empty" title={tl('لا توجد سجلات مُدارة بعد.')} description={tl('أضف سجلاً تجارياً لربطه بالموظفين وتتبع تاريخ انتهائه.')} />
            )}
            {!isLoading && managedRecords.length > 0 && (
              <div className="max-h-[430px] overflow-auto">
                <table className="data-table w-full text-sm">
                  <thead className="sticky top-0 z-10 bg-muted/95 text-xs text-muted-foreground">
                    <tr className="border-b border-border/60">
                      <th className="px-1.5 py-2 text-start">{tl('اسم السجل')}</th>
                      <th className="px-1.5 py-2 text-center data-table-numeric">{tl('رقم السجل')}</th>
                      <th className="px-1.5 py-2 text-center data-table-numeric">{tl('تكلفة الفرد')}</th>
                      <th className="px-1.5 py-2 text-center">{tl('الدورية')}</th>
                      <th className="px-1.5 py-2 text-center data-table-numeric">{tl('الحد الأدنى للفرد')}</th>
                      <th className="px-1.5 py-2 text-center data-table-numeric">{tl('الموظفون')}</th>
                      <th className="px-1.5 py-2 text-center data-table-numeric">{tl('الحد الأدنى للجميع')}</th>
                      <th className="table-col-compact px-1.5 py-2 text-center">{tl('الإجراءات')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {managedRecords.map((record) => {
                      const isEditing = editingId === record.id;
                      const rowBusy = busyAction === `update:${record.id}` || busyAction === `delete:${record.id}`;
                      const renewalTotal = calculateMinimumRenewalTotal(record);
                      const renewalCostPerEmployee = calculateMinimumRenewalCostPerEmployee(record);
                      return (
                        <tr key={`${record.id ?? 'legacy'}-${record.name}`} className="hover:bg-muted/20">
                          <td className="px-1.5 py-2 font-semibold text-foreground">
                            {isEditing ? (
                              <div>
                                <Input value={editingForm.name ?? ''} onChange={(event) => setEditField('name', event.target.value)} disabled={rowBusy}
                                  autoFocus // skipcq: JS-0757
                                  className="h-9" />
                                {editErrors.name?.message && <p className="mt-1 text-xs text-destructive">{tl(editErrors.name.message)}</p>}
                              </div>
                            ) : record.name}
                          </td>
                          <td className="px-1.5 py-2 text-center data-table-numeric">
                            {isEditing ? (
                              <Input value={editingForm.registrationNumber ?? ''} onChange={(event) => setEditField('registrationNumber', event.target.value)} disabled={rowBusy} dir="ltr" className="h-9 text-center data-table-numeric" />
                            ) : (record.registration_number || tl('غير محدد'))}
                          </td>
                          <td className="px-1.5 py-2 text-center font-medium data-table-numeric">
                            {isEditing ? (
                              <div>
                                <Input value={editingForm.residencyRenewalMonthlyCost ?? ''} onChange={(event) => setEditField('residencyRenewalMonthlyCost', event.target.value)} disabled={rowBusy} inputMode="decimal" min="0" step="0.01" type="number" dir="ltr" className="h-9 text-center data-table-numeric" />
                                {editErrors.residencyRenewalMonthlyCost?.message && <p className="mt-1 text-xs text-destructive">{tl(editErrors.residencyRenewalMonthlyCost.message)}</p>}
                              </div>
                            ) : formatOptionalMoney(record.residency_renewal_monthly_cost)}
                          </td>
                          <td className="px-1.5 py-2 text-center">
                            {isEditing ? (
                              <Select value={editingForm.residencyRenewalCostPeriod} onValueChange={(value) => setEditField('residencyRenewalCostPeriod', value === 'yearly' ? 'yearly' : 'monthly')} disabled={rowBusy}>
                                <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                                <SelectContent><SelectItem value="monthly">{tl('شهري')}</SelectItem><SelectItem value="yearly">{tl('سنوي')}</SelectItem></SelectContent>
                              </Select>
                            ) : renewalPeriodLabel(record.residency_renewal_cost_period)}
                          </td>
                          <td className="px-1.5 py-2 text-center font-semibold data-table-numeric">{formatOptionalMoney(renewalCostPerEmployee)}</td>
                          <td className="px-1.5 py-2 text-center data-table-numeric">{fmtNum(record.usage_count)}</td>
                          <td className="px-1.5 py-2 text-center font-semibold data-table-numeric">{formatOptionalMoney(renewalTotal)}</td>
                          <td className="px-1.5 py-2">
                            <div className="flex items-center justify-center gap-1">
                              {isEditing ? (
                                <>
                                  <Button type="button" size="icon" className="h-8 w-8" onClick={handleSaveEdit} disabled={rowBusy} title={tl('حفظ')} aria-label={tl('حفظ تعديلات السجل')}>
                                    {rowBusy ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                                  </Button>
                                  <Button type="button" size="icon" variant="outline" className="h-8 w-8" onClick={cancelEdit} disabled={rowBusy} title={tl('إلغاء')} aria-label={tl('إلغاء تعديل السجل')}>
                                    <X size={14} />
                                  </Button>
                                </>
                              ) : (
                                <>
                                  <Button
                                    type="button"
                                    size="icon"
                                    variant="outline"
                                    className="h-8 w-8"
                                    onClick={() => startEdit(record)}
                                    disabled={!canMutate || !record.id}
                                    title={tl('تعديل')}
                                    aria-label={tl('تعديل {{name}}', { name: record.name })}
                                  >
                                    <Edit size={14} />
                                  </Button>
                                  <Button type="button" size="icon" variant="ghost" className="h-8 w-8 text-destructive hover:text-destructive" onClick={() => { if (record.id) setDeleteTarget({ id: record.id, name: record.name }); }} disabled={!canMutate || !record.id} title={tl('حذف')} aria-label={tl('حذف {{name}}', { name: record.name })}>
                                    {rowBusy ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} className="text-destructive" />}
                                  </Button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {unmanagedRecords.length > 0 && (
            <div className="rounded-lg border border-warning/30 bg-warning/5 px-4 py-3">
              <h3 className="text-sm font-semibold text-foreground">{tl('قيم موجودة على الموظفين وغير مُدارة')}</h3>
              <p className="mt-0.5 text-xs text-muted-foreground">{tl('أضف هذه القيم كسجلات مُدارة حتى تدخل تكلفة التجديد في التنبيهات.')}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {unmanagedRecords.map((record) => (
                  <span key={record.name} className="inline-flex items-center gap-2 rounded-full border border-border bg-background px-3 py-1 text-xs font-medium text-foreground">
                    {record.name}
                    <span className="text-muted-foreground data-table-numeric">{tl('{{usage_count}} موظف', { usage_count: fmtNum(record.usage_count) })}</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end">
            <Button type="button" variant="outline" onClick={onClose} className="gap-2">
              <X size={14} />
              {tl('إغلاق')}
            </Button>
          </div>
        </div>
        <DestructiveConfirmDialog
          open={deleteTarget !== null}
          title={t('confirmCommercialRecordDeleteTitle')}
          description={t('confirmCommercialRecordDeleteDescription', { name: deleteTarget?.name ?? '' })}
          confirmLabel={t('confirmDeleteAction')}
          pending={deletePending}
          onOpenChange={(nextOpen) => { if (!nextOpen && !deletePending) setDeleteTarget(null); }}
          onConfirm={() => { confirmDelete().catch(() => {}); }}
        />
      </DialogContent>
    </Dialog>
  );
}
