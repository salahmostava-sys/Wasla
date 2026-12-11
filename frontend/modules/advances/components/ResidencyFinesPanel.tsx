import { useRef, useState, type ReactNode, type Ref } from 'react';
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
import { FileActionsMenu } from '@shared/components/table/FileActionsMenu';
import { toast } from '@shared/components/ui/sonner';
import { formatCurrency } from '@shared/lib/formatters';
import { printHtmlTable } from '@shared/lib/printTable';
import { downloadAoaWorkbook, readExcelMatrix } from '@shared/lib/xlsx';
import { defaultQueryRetry } from '@shared/lib/query';
import { getErrorMessage } from '@services/serviceError';
import { residencyFineService, type ResidencyFine } from '@services/residencyFineService';
import { payrollChangedForAllMonths } from '@modules/salaries/lib/payrollFreshness';
import { AdvanceImportError } from '../lib/advanceImport';
import { prepareResidencyFineImport, residencyFineExportRow, RESIDENCY_FINE_HEADERS } from '../lib/residencyFineImport';

type EmployeeOption = { id: string; name: string; national_id?: string | null };
type Translate = ReturnType<typeof useTranslation>['t'];

const residencyFinesKey = (uid: string) => ['residency-fines', uid] as const;
const FIELD_LABEL = 'mb-1.5 block text-xs font-medium text-muted-foreground';
const NO_EMPLOYEE = { name: null, national_id: null };

const emptyForm = () => ({
  employeeId: '',
  amount: '',
  renewalDate: format(new Date(), 'yyyy-MM-dd'),
  applyMonth: format(new Date(), 'yyyy-MM'),
  note: '',
});
type FineForm = ReturnType<typeof emptyForm>;

const orDash = (value?: string | null) => value || '—';
const fineAmount = (fine: ResidencyFine) => Number(fine.amount) || 0;
const isPositiveAmount = (amount: number) => Number.isFinite(amount) && amount > 0;

/** The amount to record when every field the fine needs is filled in, otherwise null. */
function validFineAmount(form: FineForm): number | null {
  const amount = Number.parseFloat(form.amount);
  const complete = Boolean(form.employeeId && form.renewalDate && form.applyMonth);
  return complete && isPositiveAmount(amount) ? amount : null;
}

function fineDeleteDescription(fine: ResidencyFine, t: Translate) {
  return t('residencyFineDeleteDescription', {
    name: fine.employees?.name ?? '',
    amount: formatCurrency(fineAmount(fine), t('currencySar')),
    month: fine.apply_month,
  });
}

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
  const tableRef = useRef<HTMLTableElement>(null);
  const importPending = useRef(false);
  const [importing, setImporting] = useState(false);
  const [adding, setAdding] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<ResidencyFine | null>(null);

  const { data: fines = [], isLoading, error, refetch } = useQuery({
    queryKey: residencyFinesKey(uid),
    enabled,
    queryFn: residencyFineService.list,
    retry: defaultQueryRetry,
  });

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: residencyFinesKey(uid) }),
      payrollChangedForAllMonths(queryClient, uid),
    ]);
  };

  const exportFines = async () => {
    if (!fines.length) {
      toast.message(t('pageUiNoExportData'));
      return;
    }
    await downloadAoaWorkbook(
      [[...RESIDENCY_FINE_HEADERS], ...fines.map(residencyFineExportRow)],
      { sheetName: t('residencyFines'), fileName: `residency_fines_${format(new Date(), 'yyyy-MM-dd')}.xlsx` },
    );
  };
  const downloadTemplate = () => downloadAoaWorkbook([[...RESIDENCY_FINE_HEADERS]], {
    sheetName: t('residencyFines'),
    fileName: 'template_residency_fines.xlsx',
  });
  const printFines = () => {
    if (!tableRef.current || !fines.length) {
      toast.message(t('residencyFineEmpty'));
      return;
    }
    const table = tableRef.current.cloneNode(true) as HTMLTableElement;
    table.querySelectorAll('[data-fine-actions]').forEach((cell) => cell.remove());
    printHtmlTable(table, { title: t('residencyFines'), lang: i18n.resolvedLanguage, dir: i18n.dir() });
  };
  const importFines = async (file: File) => {
    if (!canEdit || importPending.current) return;
    importPending.current = true;
    setImporting(true);
    try {
      const inputs = prepareResidencyFineImport(await readExcelMatrix(file), employees);
      const imported = await residencyFineService.importMany(inputs);
      const summary = t('residencyFineImportResult', { imported, skipped: inputs.length - imported });
      if (imported > 0) toast.success(summary);
      else toast.message(summary);
      await refresh().catch(() => toast.error(t('residencyFineLoadError')));
    } catch (importError) {
      const description = importError instanceof AdvanceImportError
        ? t(importError.translationKey, { row: importError.row })
        : getErrorMessage(importError);
      toast.error(t('residencyFineImportError'), { description });
    } finally {
      importPending.current = false;
      setImporting(false);
    }
  };

  if (error) {
    return <QueryErrorRetry error={error} onRetry={() => refetch()} title={t('residencyFineLoadError')} />;
  }

  return (
    <section className="space-y-4" aria-label={t('residencyFines')}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted-foreground">{t('residencyFineHint')}</p>
        <div className="flex flex-wrap items-center gap-2">
          <FileActionsMenu
            loading={importing}
            onDownloadTemplate={downloadTemplate}
            onImportFile={canEdit ? importFines : undefined}
            onExport={exportFines}
            onPrint={printFines}
          />
          {canEdit && (
            <Button size="sm" className="gap-2" onClick={() => setAdding(true)}>
              <Plus size={15} aria-hidden /> {t('residencyFineAdd')}
            </Button>
          )}
        </div>
      </div>
      <ResidencyFineStats fines={fines} />
      <ResidencyFinesTable tableRef={tableRef} fines={fines} isLoading={isLoading} canDelete={canDelete} onDelete={setPendingDelete} />
      <AddResidencyFineDialog open={adding} employees={employees} onClose={() => setAdding(false)} onSaved={refresh} />
      <DeleteResidencyFineDialog fine={pendingDelete} onClose={() => setPendingDelete(null)} onDeleted={refresh} />
    </section>
  );
}

function ResidencyFineStats({ fines }: Readonly<{ fines: readonly ResidencyFine[] }>) {
  const { t } = useTranslation();
  const total = fines.reduce((sum, fine) => sum + fineAmount(fine), 0);
  return (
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
  );
}

type FinesTableProps = Readonly<{
  tableRef: Ref<HTMLTableElement>;
  fines: readonly ResidencyFine[];
  isLoading: boolean;
  canDelete: boolean;
  onDelete: (fine: ResidencyFine) => void;
}>;

function ResidencyFinesTable({ tableRef, fines, isLoading, canDelete, onDelete }: FinesTableProps) {
  const { t } = useTranslation();
  if (!isLoading && fines.length === 0) {
    return <TableStatusPanel status="empty" title={t('residencyFineEmpty')} description={t('residencyFineEmptyHint')} />;
  }
  return (
    <TableScrollRegion ariaLabel={t('residencyFineTable')} className="data-table-wrapper">
      <table ref={tableRef} className="data-table" aria-busy={isLoading}>
        <ResidencyFinesTableHead canDelete={canDelete} />
        <tbody>
          {fines.map((fine) => <ResidencyFineRow key={fine.id} fine={fine} canDelete={canDelete} onDelete={onDelete} />)}
        </tbody>
      </table>
    </TableScrollRegion>
  );
}

function ResidencyFinesTableHead({ canDelete }: Readonly<{ canDelete: boolean }>) {
  const { t } = useTranslation();
  return (
    <thead>
      <tr>
        <th scope="col">{t('residencyFineRider')}</th>
        <th scope="col">{t('advanceResidencyNumber')}</th>
        <th scope="col">{t('residencyFineRenewalDate')}</th>
        <th scope="col" className="data-table-numeric">{t('advanceAmount', { currency: t('currencySar') })}</th>
        <th scope="col">{t('residencyFineDeductionMonth')}</th>
        <th scope="col">{t('notes')}</th>
        {canDelete ? <th scope="col" data-fine-actions><span className="table-col-compact sr-only">{t('actions')}</span></th> : null}
      </tr>
    </thead>
  );
}

function ResidencyFineRow({ fine, canDelete, onDelete }: Readonly<{
  fine: ResidencyFine;
  canDelete: boolean;
  onDelete: (fine: ResidencyFine) => void;
}>) {
  const { t } = useTranslation();
  const employee = fine.employees ?? NO_EMPLOYEE;
  const name = orDash(employee.name);
  return (
    <tr>
      <td className="font-semibold">{name}</td>
      <td className="tabular-nums"><span dir="ltr">{orDash(employee.national_id)}</span></td>
      <td className="tabular-nums"><span dir="ltr">{orDash(fine.incident_date)}</span></td>
      <td className="data-table-numeric">{formatCurrency(fineAmount(fine), t('currencySar'))}</td>
      <td className="tabular-nums"><span dir="ltr">{fine.apply_month}</span></td>
      <td className="max-w-64 truncate" title={fine.note || undefined}>{orDash(fine.note)}</td>
      {canDelete ? (
        <td className="text-end" data-fine-actions>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
            aria-label={t('residencyFineDeleteFor', { name })}
            onClick={() => onDelete(fine)}
          >
            <Trash2 size={15} aria-hidden />
          </Button>
        </td>
      ) : null}
    </tr>
  );
}

function AddResidencyFineDialog({ open, employees, onClose, onSaved }: Readonly<{
  open: boolean;
  employees: readonly EmployeeOption[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}>) {
  const { t, i18n } = useTranslation();
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const close = () => {
    onClose();
    setForm(emptyForm());
    setFormError(null);
  };

  const update = (patch: Partial<FineForm>) => {
    setForm((prev) => ({ ...prev, ...patch }));
    setFormError(null);
  };

  const save = async () => {
    const amount = validFineAmount(form);
    if (amount === null) {
      setFormError(t('residencyFineInvalid'));
      return;
    }
    setSaving(true);
    try {
      await residencyFineService.create({ ...form, amount });
      toast.success(t('residencyFineAdded'));
      close();
      await onSaved();
    } catch (saveError) {
      toast.error(t('residencyFineSaveError'), { description: getErrorMessage(saveError) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) close(); }}>
      <DialogContent className="max-w-lg" dir={i18n.dir()}>
        <DialogHeader>
          <DialogTitle>{t('residencyFineAdd')}</DialogTitle>
        </DialogHeader>
        <FineFormFields form={form} employees={employees} onChange={update} />
        {formError ? <p role="alert" className="text-sm text-destructive">{formError}</p> : null}
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={close}>{t('cancel')}</Button>
          <Button onClick={() => save()} disabled={saving}>{saving ? t('saving') : t('save')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function FineField({ id, label, children }: Readonly<{ id: string; label: string; children: ReactNode }>) {
  return (
    <div>
      <label htmlFor={id} className={FIELD_LABEL}>{label}</label>
      {children}
    </div>
  );
}

function FineFormFields({ form, employees, onChange }: Readonly<{
  form: FineForm;
  employees: readonly EmployeeOption[];
  onChange: (patch: Partial<FineForm>) => void;
}>) {
  const { t } = useTranslation();
  const riders = employees.map((employee) => ({
    value: employee.id,
    label: employee.name,
    textValue: `${employee.name} ${employee.national_id ?? ''}`,
  }));
  return (
    <div className="grid grid-cols-1 gap-x-3 gap-y-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <span className={FIELD_LABEL}>{t('residencyFineRider')}</span>
        <Autocomplete
          aria-label={t('advanceSelectRider')}
          placeholder={t('advanceSearchRider')}
          emptyContent={t('advanceNoMatchingRider')}
          items={riders}
          onSelect={(employeeId) => onChange({ employeeId })}
        />
      </div>
      <FineField id="residency-fine-amount" label={t('advanceAmount', { currency: t('currencySar') })}>
        <Input
          id="residency-fine-amount"
          type="number"
          inputMode="decimal"
          dir="ltr"
          className="text-start tabular-nums"
          value={form.amount}
          onChange={(event) => onChange({ amount: event.target.value })}
          placeholder="0"
        />
      </FineField>
      <FineField id="residency-fine-date" label={t('residencyFineRenewalDate')}>
        <Input
          id="residency-fine-date"
          type="date"
          value={form.renewalDate}
          onChange={(event) => onChange({ renewalDate: event.target.value })}
        />
      </FineField>
      <FineField id="residency-fine-month" label={t('residencyFineDeductionMonth')}>
        <Input
          id="residency-fine-month"
          type="month"
          dir="ltr"
          value={form.applyMonth}
          onChange={(event) => onChange({ applyMonth: event.target.value })}
        />
      </FineField>
      <FineField id="residency-fine-note" label={t('notes')}>
        <Input
          id="residency-fine-note"
          value={form.note}
          onChange={(event) => onChange({ note: event.target.value })}
        />
      </FineField>
    </div>
  );
}

function DeleteResidencyFineDialog({ fine, onClose, onDeleted }: Readonly<{
  fine: ResidencyFine | null;
  onClose: () => void;
  onDeleted: () => Promise<void>;
}>) {
  const { t } = useTranslation();
  const [deleting, setDeleting] = useState(false);

  const confirmDelete = async () => {
    if (!fine) return;
    setDeleting(true);
    try {
      await residencyFineService.remove(fine.id);
      toast.success(t('residencyFineDeleted'));
      onClose();
      await onDeleted();
    } catch (deleteError) {
      toast.error(t('residencyFineSaveError'), { description: getErrorMessage(deleteError) });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <DestructiveConfirmDialog
      open={fine !== null}
      title={t('residencyFineDeleteTitle')}
      description={fine ? fineDeleteDescription(fine, t) : ''}
      confirmLabel={t('delete')}
      pending={deleting}
      onOpenChange={(open) => { if (!open) onClose(); }}
      onConfirm={() => confirmDelete()}
    />
  );
}
