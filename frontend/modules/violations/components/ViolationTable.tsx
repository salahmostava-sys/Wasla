import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DestructiveConfirmDialog } from '@shared/components/DestructiveConfirmDialog';
import { Button } from '@shared/components/ui/button';
import { CheckCircle2, Edit, Trash2, FilterX, MoreVertical } from 'lucide-react';
import { Checkbox } from '@shared/components/ui/checkbox';
import { sortArrowOrNeutral } from '@shared/lib/sortTableIndicators';
import { ColumnFilterPopover, ColumnTextFilter } from '@shared/components/table/ColumnFilterPopover';
import type { ViolationRecord, ViolationSortFieldKey } from '@modules/violations/types/violation.types';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@shared/components/ui/dropdown-menu';
import {
  EMPTY_VIOLATION_COLUMN_FILTERS,
  VIOLATION_COLUMNS,
  buildViolationCellText,
  type ViolationColumnKey,
} from '@modules/violations/lib/violationTableColumns';
import {
  deleteViolationButtonLabel,
} from '@modules/violations/lib/violationUtils';
import { useTl } from '@app/i18n/literals';

type ViolationTableProps = Readonly<{
  violationsLoading: boolean;
  filteredSortedViolations: ViolationRecord[];
  toggleVSort: (field: ViolationSortFieldKey) => void;
  vSortField: ViolationSortFieldKey;
  vSortDir: 'asc' | 'desc';
  perms: { can_edit: boolean; can_delete: boolean };
  openEditViolation: (v: ViolationRecord) => void;
  handleDeleteViolation: (id: string) => void | Promise<void>;
  deletingId: string | null;
  handleDeleteViolations: (ids: string[]) => Promise<void>;
  handlePaymentStatusChange: (id: string, paymentStatus: 'paid' | 'unpaid') => Promise<void>;
}>;

export default function ViolationTable({
  violationsLoading,
  filteredSortedViolations,
  toggleVSort,
  vSortField,
  vSortDir,
  perms,
  openEditViolation,
  handleDeleteViolation,
  deletingId,
  handleDeleteViolations,
  handlePaymentStatusChange,
}: Readonly<ViolationTableProps>) {
  const tl = useTl();
  const [columnFilters, setColumnFilters] = useState<Record<ViolationColumnKey, string>>(EMPTY_VIOLATION_COLUMN_FILTERS);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const { t } = useTranslation();
  const [deleteTarget, setDeleteTarget] = useState<{ ids: string[]; bulk: boolean } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      if (deleteTarget.bulk) {
        await handleDeleteViolations(deleteTarget.ids);
        setSelectedIds(new Set());
      } else {
        await handleDeleteViolation(deleteTarget.ids[0]);
      }
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  const rows = useMemo(
    () => filteredSortedViolations.map((v) => {
      return { violation: v, cells: buildViolationCellText(v) };
    }),
    [filteredSortedViolations],
  );

  const visibleRows = useMemo(() => {
    const active = Object.entries(columnFilters).filter(([, term]) => term.trim());
    if (active.length === 0) return rows;
    return rows.filter((row) => active.every(([key, term]) => (
      row.cells[key as ViolationColumnKey].toLocaleLowerCase().includes(term.trim().toLocaleLowerCase())
    )));
  }, [rows, columnFilters]);

  const hasActiveFilters = Object.values(columnFilters).some((term) => term.trim());
  const allVisibleSelected = visibleRows.length > 0 && visibleRows.every((row) => selectedIds.has(row.violation.id));
  const setFilter = (key: ViolationColumnKey, value: string) =>
    setColumnFilters((current) => ({ ...current, [key]: value }));

  if (violationsLoading) {
    return <div className="p-10 text-center text-muted-foreground text-sm">{tl('جارٍ التحميل…')}</div>;
  }
  if (filteredSortedViolations.length === 0) {
    return (
      <div className="p-12 text-center text-muted-foreground">
        <CheckCircle2 className="mx-auto mb-3 text-success opacity-30" size={48} />
        <p className="font-medium">{tl('لا توجد نتائج مطابقة')}</p>
        <p className="text-sm mt-1">{tl('غيّر الفلاتر أو قم بتسجيل مخالفات جديدة.')}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col">
      {perms.can_delete && (
        <div className="flex items-center justify-end border-b px-3 py-2">
          <Button variant="destructive" size="sm" disabled={selectedIds.size === 0 || deleting} onClick={() => setDeleteTarget({ ids: [...selectedIds], bulk: true })}>
            <Trash2 size={14} />{' '}{tl('حذف المحدد ({{size}})', { size: selectedIds.size })}
          </Button>
        </div>
      )}
      {hasActiveFilters && (
        <div className="flex items-center justify-between gap-3 border-b border-border/50 px-3 py-1.5 text-xs">
          <span className="font-medium text-foreground">
            {tl('{{value}} من {{value2}} سجل', { value: visibleRows.length.toLocaleString('en-US'), value2: rows.length.toLocaleString('en-US') })}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 gap-1.5 text-xs"
            onClick={() => setColumnFilters(EMPTY_VIOLATION_COLUMN_FILTERS)}
          >
            <FilterX size={13} />{' '}{tl('مسح فلاتر الأعمدة')}
          </Button>
        </div>
      )}

      <div className="overflow-x-auto max-h-[65vh]">
        <table data-sort-managed className="data-table data-table-compact w-full ">
          <thead className="sticky top-0 z-20">
            <tr>
              <th className="w-10"><Checkbox checked={allVisibleSelected} onCheckedChange={(value) => {
                setSelectedIds(value === true ? new Set(visibleRows.map((row) => row.violation.id)) : new Set());
              }} aria-label={tl('تحديد كل المخالفات الظاهرة')} /></th>
              {VIOLATION_COLUMNS.map((col) => (
                <th key={col.key} className={`${col.className ?? ''} border-s border-border/30`}>
                  <div className="flex items-center justify-start gap-0.5">
                    {col.sortField ? (
                      <Button
                        variant="ghost"
                        type="button"
                        onClick={() => col.sortField && toggleVSort(col.sortField)}
                        className="h-auto min-w-0 select-none bg-transparent p-0 text-inherit text-xs font-bold hover:bg-transparent hover:underline"
                      >
                        {col.label} {sortArrowOrNeutral(vSortField, col.sortField, vSortDir, '')}
                      </Button>
                    ) : (
                      <span>{col.label}</span>
                    )}
                    <ColumnFilterPopover
                      label={col.label}
                      active={Boolean(columnFilters[col.key].trim())}
                      onClear={() => setFilter(col.key, '')}
                    >
                      <ColumnTextFilter
                        value={columnFilters[col.key]}
                        onChange={(value) => setFilter(col.key, value)}
                      />
                    </ColumnFilterPopover>
                  </div>
                </th>
              ))}
              <th className="w-12 min-w-12 max-w-12 border-s border-border/30 px-1 text-center">{tl('إجراءات')}</th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.map(({ violation: v, cells }) => (
              <tr key={v.id} className="hover:bg-muted/20 transition-colors">
                <td><Checkbox checked={selectedIds.has(v.id)} onCheckedChange={(value) => setSelectedIds((current) => {
                  const next = new Set(current);
                  if (value === true) next.add(v.id); else next.delete(v.id);
                  return next;
                })} aria-label={tl('تحديد المخالفة {{value}}', { value: cells.number || v.id })} /></td>
                <td className="border-s border-border/20 whitespace-nowrap font-mono font-sans font-bold tabular-nums tracking-tight text-xs">{cells.number || '—'}</td>
                <td className="border-s border-border/20 whitespace-nowrap font-mono font-sans font-bold tabular-nums tracking-tight">{cells.incident_date || '—'}</td>
                <td className="border-s border-border/20 whitespace-nowrap font-mono font-sans font-bold tabular-nums tracking-tight">{cells.time || '—'}</td>
                <td className="border-s border-border/20 whitespace-nowrap">{cells.city || '—'}</td>
                <td className="border-s border-border/20 whitespace-nowrap font-mono font-sans font-bold tabular-nums tracking-tight">
                  {cells.amount ? tl('{{amount}} ر.س', { amount: cells.amount }) : '—'}
                </td>
                <td className="border-s border-border/20 text-start">
                  <span className="block max-w-[320px] truncate" title={cells.description}>{cells.description || '—'}</span>
                </td>
                <td className="border-s border-border/20 whitespace-nowrap font-mono font-sans font-bold tabular-nums tracking-tight">{cells.plate || '—'}</td>
                <td className="border-s border-border/20 whitespace-nowrap">{cells.brand || '—'}</td>
                <td className="border-s border-border/20 whitespace-nowrap font-semibold text-start">{cells.employee_name || '—'}</td>
                <td className="border-s border-border/20">
                  <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold ${v.payment_status === 'paid' ? 'border-success/30 bg-success/10 text-success' : 'border-warning/30 bg-warning/10 text-foreground'}`}>
                    {cells.status}
                  </span>
                </td>
                <td className="border-s border-border/20 whitespace-nowrap font-mono tabular-nums">{cells.month || '—'}</td>
                <td className="border-s border-border/20 text-start text-muted-foreground">
                  <span className="block max-w-[260px] truncate" title={cells.notes}>{cells.notes || '—'}</span>
                </td>
                <td className="w-12 min-w-12 max-w-12 border-s border-border/20 px-1 text-center">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="h-8 w-8" aria-label={tl('إجراءات المخالفة')}><MoreVertical size={17} /></Button></DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem disabled={!perms.can_edit} onClick={() => openEditViolation(v)}><Edit size={14} />{' '}{tl('تعديل')}</DropdownMenuItem>
                      <DropdownMenuItem disabled={!perms.can_edit} onClick={() => handlePaymentStatusChange(v.id, v.payment_status === 'paid' ? 'unpaid' : 'paid')}><CheckCircle2 size={14} /> {v.payment_status === 'paid' ? tl('تسجيل: لم يتم السداد') : tl('تسجيل: تم السداد')}</DropdownMenuItem>
                      <DropdownMenuItem className="text-destructive focus:text-destructive" disabled={!perms.can_delete || deletingId === v.id} onClick={() => setDeleteTarget({ ids: [v.id], bulk: false })}><Trash2 size={14} /> {deleteViolationButtonLabel(deletingId, v.id)}</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {visibleRows.length === 0 && (
          <div className="p-8 text-center text-sm text-muted-foreground">
            {tl('لا توجد صفوف مطابقة لفلاتر الأعمدة.')}
          </div>
        )}
      </div>
      <DestructiveConfirmDialog
        open={deleteTarget !== null}
        title={t('confirmReviewDeleteTitle')}
        description={deleteTarget?.bulk
          ? t('confirmSelectedViolationsDeleteDescription', { count: deleteTarget.ids.length })
          : t('confirmViolationDeleteDescription')}
        confirmLabel={t('confirmDeleteAction')}
        pending={deleting}
        onOpenChange={(open) => { if (!open && !deleting) setDeleteTarget(null); }}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}
