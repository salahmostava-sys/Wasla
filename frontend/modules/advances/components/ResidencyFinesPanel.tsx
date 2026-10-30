import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { format } from 'date-fns';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { Autocomplete } from '@shared/components/ui/autocomplete';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@shared/components/ui/dialog';
import { TableScrollRegion } from '@shared/components/ui/table-scroll-region';
import { TableStatusPanel } from '@shared/components/ui/table-status-panel';
import { DestructiveConfirmDialog } from '@shared/components/DestructiveConfirmDialog';
import { QueryErrorRetry } from '@shared/components/QueryErrorRetry';
import { toast } from '@shared/components/ui/sonner';
import { formatCurrency } from '@shared/lib/formatters';
import { defaultQueryRetry } from '@shared/lib/query';
import { getErrorMessage } from '@services/serviceError';
import { residencyFineService, type ResidencyFine } from '@services/residencyFineService';
import { salaryQueryKeys } from '@modules/salaries/lib/queryKeys';

type EmployeeOption = { id: string; name: string; national_id?: string | null };

const residencyFinesKey = (uid: string) => ['residency-fines', uid] as const;
const FIELD_LABEL = 'mb-1.5 block text-xs font-medium text-muted-foreground';

const emptyForm = () => ({
  employeeId: '',
  amount: '',
  renewalDate: format(new Date(), 'yyyy-MM-dd'),
  applyMonth: format(new Date(), 'yyyy-MM'),
  note: '',
});

/**
 * Residency renewal fines, kept on the advances page because both are amounts a rider
 * owes that come out of pay. Each fine is a `fine` deduction for its month, so payroll
 * shows it in the «مخالفات» column without any change on that side.
 */
export function ResidencyFinesPanel({
  uid,
  enabled,
  employees,
  canEdit,
  canDelete,
}: Readonly<{
  uid: string;
  enabled: boolean;
  employees: readonly EmployeeOption[];
  canEdit: boolean;
  canDelete: boolean;
}>) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ResidencyFine | null>(null);
  const [deleting, setDeleting] = useState(false);

  const { data: fines = [], isLoading, error, refetch } = useQuery({
    queryKey: residencyFinesKey(uid),
    enabled,
    queryFn: residencyFineService.list,
    retry: defaultQueryRetry,
  });

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: residencyFinesKey(uid) }),
      queryClient.invalidateQueries({ queryKey: salaryQueryKeys.all(uid) }),
    ]);
  };

  const closeAdd = () => {
    setAdding(false);
    setForm(emptyForm());
    setFormError(null);
  };

  const save = async () => {
    const amount = Number.parseFloat(form.amount);
    if (!form.employeeId || !Number.isFinite(amount) || amount <= 0 || !form.renewalDate || !form.applyMonth) {
      setFormError(t('residencyFineInvalid'));
      return;
    }
    setSaving(true);
    try {
      await residencyFineService.create({ ...form, amount });
      toast.success(t('residencyFineAdded'));
      closeAdd();
      await refresh();
    } catch (saveError) {
      toast.error(t('residencyFineSaveError'), { description: getErrorMessage(saveError) });
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await residencyFineService.remove(pendingDelete.id);
      toast.success(t('residencyFineDeleted'));
      setPendingDelete(null);
      await refresh();
    } catch (deleteError) {
      toast.error(t('residencyFineSaveError'), { description: getErrorMessage(deleteError) });
    } finally {
      setDeleting(false);
    }
  };

  if (error) {
    return <QueryErrorRetry error={error} onRetry={() => refetch()} title={t('residencyFineLoadError')} />;
  }

  const total = fines.reduce((sum, fine) => sum + (Number(fine.amount) || 0), 0);

  return (
    <section className="space-y-4" aria-label={t('residencyFines')}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted-foreground">{t('residencyFineHint')}</p>
        {canEdit ? (
          <Button className="gap-2" onClick={() => setAdding(true)}>
            <Plus size={15} aria-hidden /> {t('residencyFineAdd')}
          </Button>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-3 md:max-w-md">
        {[
          { label: t('residencyFineCount'), value: fines.length },
          { label: t('residencyFineTotal'), value: formatCurrency(total, t('currencySar')) },
        ].map((stat) => (
          <div key={stat.label} className="min-w-0 rounded-xl border bg-card px-4 py-3">
            <p className="truncate text-sm text-muted-foreground">{stat.label}</p>
            <p className="kpi-value mt-1 truncate text-xl text-foreground">{stat.value}</p>
          </div>
        ))}
      </div>

      {!isLoading && fines.length === 0 ? (
        <TableStatusPanel status="empty" title={t('residencyFineEmpty')} description={t('residencyFineEmptyHint')} />
      ) : (
        <TableScrollRegion ariaLabel={t('residencyFineTable')} className="data-table-wrapper">
          <table className="data-table" aria-busy={isLoading}>
            <thead>
              <tr>
                <th scope="col">{t('residencyFineRider')}</th>
                <th scope="col">{t('advanceResidencyNumber')}</th>
                <th scope="col">{t('residencyFineRenewalDate')}</th>
                <th scope="col" className="data-table-numeric">{t('advanceAmount', { currency: t('currencySar') })}</th>
                <th scope="col">{t('residencyFineDeductionMonth')}</th>
                <th scope="col">{t('notes')}</th>
                {canDelete ? <th scope="col"><span className="sr-only">{t('actions')}</span></th> : null}
              </tr>
            </thead>
            <tbody>
              {fines.map((fine) => {
                const name = fine.employees?.name ?? '—';
                return (
                  <tr key={fine.id}>
                    <td className="font-semibold">{name}</td>
                    <td dir="ltr" className="tabular-nums">{fine.employees?.national_id ?? '—'}</td>
                    <td dir="ltr" className="tabular-nums">{fine.incident_date ?? '—'}</td>
                    <td className="data-table-numeric">{formatCurrency(Number(fine.amount) || 0, t('currencySar'))}</td>
                    <td dir="ltr" className="tabular-nums">{fine.apply_month}</td>
                    <td className="max-w-64 truncate" title={fine.note ?? undefined}>{fine.note || '—'}</td>
                    {canDelete ? (
                      <td className="text-end">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                          aria-label={t('residencyFineDeleteFor', { name })}
                          onClick={() => setPendingDelete(fine)}
                        >
                          <Trash2 size={15} aria-hidden />
                        </Button>
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableScrollRegion>
      )}

      <Dialog open={adding} onOpenChange={(open) => (open ? setAdding(true) : closeAdd())}>
        <DialogContent className="max-w-lg" dir={i18n.dir()}>
          <DialogHeader>
            <DialogTitle>{t('residencyFineAdd')}</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-x-3 gap-y-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <span className={FIELD_LABEL}>{t('residencyFineRider')}</span>
              <Autocomplete
                aria-label={t('advanceSelectRider')}
                placeholder={t('advanceSearchRider')}
                emptyContent={t('advanceNoMatchingRider')}
                items={employees.map((employee) => ({
                  value: employee.id,
                  label: employee.name,
                  textValue: `${employee.name} ${employee.national_id ?? ''}`,
                }))}
                onSelect={(employeeId) => { setForm((prev) => ({ ...prev, employeeId })); setFormError(null); }}
              />
            </div>
            <div>
              <label htmlFor="residency-fine-amount" className={FIELD_LABEL}>{t('advanceAmount', { currency: t('currencySar') })}</label>
              <Input
                id="residency-fine-amount"
                type="number"
                inputMode="decimal"
                dir="ltr"
                className="text-start tabular-nums"
                value={form.amount}
                onChange={(event) => { setForm((prev) => ({ ...prev, amount: event.target.value })); setFormError(null); }}
                placeholder="0"
              />
            </div>
            <div>
              <label htmlFor="residency-fine-date" className={FIELD_LABEL}>{t('residencyFineRenewalDate')}</label>
              <Input
                id="residency-fine-date"
                type="date"
                value={form.renewalDate}
                onChange={(event) => setForm((prev) => ({ ...prev, renewalDate: event.target.value }))}
              />
            </div>
            <div>
              <label htmlFor="residency-fine-month" className={FIELD_LABEL}>{t('residencyFineDeductionMonth')}</label>
              <Input
                id="residency-fine-month"
                type="month"
                dir="ltr"
                value={form.applyMonth}
                onChange={(event) => setForm((prev) => ({ ...prev, applyMonth: event.target.value }))}
              />
            </div>
            <div>
              <label htmlFor="residency-fine-note" className={FIELD_LABEL}>{t('notes')}</label>
              <Input
                id="residency-fine-note"
                value={form.note}
                onChange={(event) => setForm((prev) => ({ ...prev, note: event.target.value }))}
              />
            </div>
          </div>
          {formError ? <p role="alert" className="text-sm text-destructive">{formError}</p> : null}
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={closeAdd}>{t('cancel')}</Button>
            <Button onClick={() => void save()} disabled={saving}>{saving ? t('saving') : t('save')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <DestructiveConfirmDialog
        open={pendingDelete !== null}
        title={t('residencyFineDeleteTitle')}
        description={pendingDelete ? t('residencyFineDeleteDescription', {
          name: pendingDelete.employees?.name ?? '',
          amount: formatCurrency(Number(pendingDelete.amount) || 0, t('currencySar')),
          month: pendingDelete.apply_month,
        }) : ''}
        confirmLabel={t('delete')}
        pending={deleting}
        onOpenChange={(open) => { if (!open) setPendingDelete(null); }}
        onConfirm={() => void confirmDelete()}
      />
    </section>
  );
}
