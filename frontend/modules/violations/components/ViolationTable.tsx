import { useMemo, useState } from 'react';
import { Button } from '@shared/components/ui/button';
import { CheckCircle2, Edit, Trash2, CreditCard, FilterX } from 'lucide-react';
import { Checkbox } from '@shared/components/ui/checkbox';
import { sortArrowOrNeutral } from '@shared/lib/sortTableIndicators';
import { ColumnFilterPopover, ColumnTextFilter } from '@shared/components/table/ColumnFilterPopover';
import type { ViolationRecord, ViolationSortFieldKey } from '@modules/violations/types/violation.types';
import { ViolationAdvanceStatusCell } from '@modules/violations/components/ViolationAdvanceStatusCell';
import {
  EMPTY_VIOLATION_COLUMN_FILTERS,
  VIOLATION_COLUMNS,
  buildViolationCellText,
  type ViolationColumnKey,
} from '@modules/violations/lib/violationTableColumns';
import {
  convertToAdvanceTitle,
  convertToAdvanceButtonLabel,
  deleteViolationButtonLabel,
  violationApprovalBadgeClasses,
} from '@modules/violations/lib/violationUtils';

type ViolationTableProps = Readonly<{
  violationsLoading: boolean;
  filteredSortedViolations: ViolationRecord[];
  toggleVSort: (field: ViolationSortFieldKey) => void;
  vSortField: ViolationSortFieldKey;
  vSortDir: 'asc' | 'desc';
  perms: { can_edit: boolean; can_delete: boolean };
  isViolationConvertedToAdvance: (v: ViolationRecord) => boolean;
  openEditViolation: (v: ViolationRecord) => void;
  handleDeleteViolation: (id: string) => void;
  handleConvertToAdvance: (v: ViolationRecord) => void;
  deletingId: string | null;
  convertingId: string | null;
  handleDeleteViolations: (ids: string[]) => Promise<void>;
}>;

export default function ViolationTable({
  violationsLoading,
  filteredSortedViolations,
  toggleVSort,
  vSortField,
  vSortDir,
  perms,
  isViolationConvertedToAdvance,
  openEditViolation,
  handleDeleteViolation,
  handleConvertToAdvance,
  deletingId,
  convertingId,
  handleDeleteViolations,
}: Readonly<ViolationTableProps>) {
  const [columnFilters, setColumnFilters] = useState<Record<ViolationColumnKey, string>>(EMPTY_VIOLATION_COLUMN_FILTERS);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const rows = useMemo(
    () => filteredSortedViolations.map((v) => {
      const convertedAdv = isViolationConvertedToAdvance(v);
      return { violation: v, convertedAdv, cells: buildViolationCellText(v, convertedAdv) };
    }),
    [filteredSortedViolations, isViolationConvertedToAdvance],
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
    return <div className="p-10 text-center text-muted-foreground text-sm">جارٍ التحميل...</div>;
  }
  if (filteredSortedViolations.length === 0) {
    return (
      <div className="p-12 text-center text-muted-foreground">
        <CheckCircle2 className="mx-auto mb-3 text-success opacity-30" size={48} />
        <p className="font-medium">لا توجد نتائج مطابقة</p>
        <p className="text-sm mt-1">غيّر الفلاتر أو قم بتسجيل مخالفات جديدة.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col">
      {perms.can_delete && (
        <div className="flex items-center justify-end border-b px-3 py-2">
          <Button variant="destructive" size="sm" disabled={selectedIds.size === 0} onClick={async () => {
            await handleDeleteViolations([...selectedIds]);
            setSelectedIds(new Set());
          }}>
            <Trash2 size={14} /> حذف المحدد ({selectedIds.size})
          </Button>
        </div>
      )}
      {hasActiveFilters && (
        <div className="flex items-center justify-between gap-3 border-b border-border/50 px-3 py-1.5 text-xs">
          <span className="font-medium text-foreground">
            {visibleRows.length.toLocaleString('en-US')} من {rows.length.toLocaleString('en-US')} سجل
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 gap-1.5 text-xs"
            onClick={() => setColumnFilters(EMPTY_VIOLATION_COLUMN_FILTERS)}
          >
            <FilterX size={13} /> مسح فلاتر الأعمدة
          </Button>
        </div>
      )}

      <div className="overflow-x-auto max-h-[65vh]">
        <table className="data-table data-table-compact w-full min-w-[1500px]">
          <thead className="sticky top-0 z-20">
            <tr>
              <th className="w-10"><Checkbox checked={allVisibleSelected} onCheckedChange={(value) => {
                setSelectedIds(value === true ? new Set(visibleRows.map((row) => row.violation.id)) : new Set());
              }} aria-label="تحديد كل المخالفات الظاهرة" /></th>
              {VIOLATION_COLUMNS.map((col) => (
                <th key={col.key} className={`${col.className ?? ''} border-s border-border/30`}>
                  <div className="flex items-center justify-center gap-0.5">
                    {col.sortField ? (
                      <Button
                        variant="ghost"
                        type="button"
                        onClick={() => toggleVSort(col.sortField!)}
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
              <th className="border-s border-border/30 min-w-[230px]">إجراءات</th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.map(({ violation: v, convertedAdv, cells }) => (
              <tr key={v.id} className="hover:bg-muted/20 transition-colors">
                <td><Checkbox checked={selectedIds.has(v.id)} onCheckedChange={(value) => setSelectedIds((current) => {
                  const next = new Set(current);
                  if (value === true) next.add(v.id); else next.delete(v.id);
                  return next;
                })} aria-label={`تحديد المخالفة ${cells.number || v.id}`} /></td>
                <td className="border-s border-border/20 whitespace-nowrap font-mono font-sans font-bold tabular-nums tracking-tight text-xs">{cells.number || '—'}</td>
                <td className="border-s border-border/20 whitespace-nowrap font-mono font-sans font-bold tabular-nums tracking-tight">{cells.incident_date || '—'}</td>
                <td className="border-s border-border/20 whitespace-nowrap font-mono font-sans font-bold tabular-nums tracking-tight">{cells.time || '—'}</td>
                <td className="border-s border-border/20 whitespace-nowrap">{cells.city || '—'}</td>
                <td className="border-s border-border/20 whitespace-nowrap font-mono font-sans font-bold tabular-nums tracking-tight">
                  {cells.amount ? `${cells.amount} ر.س` : '—'}
                </td>
                <td className="border-s border-border/20 text-start">
                  <span className="block max-w-[320px] truncate" title={cells.description}>{cells.description || '—'}</span>
                </td>
                <td className="border-s border-border/20 whitespace-nowrap font-mono font-sans font-bold tabular-nums tracking-tight">{cells.plate || '—'}</td>
                <td className="border-s border-border/20 whitespace-nowrap">{cells.brand || '—'}</td>
                <td className="border-s border-border/20 whitespace-nowrap font-semibold text-start">{cells.employee_name || '—'}</td>
                <td className="border-s border-border/20">
                  <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${violationApprovalBadgeClasses(v.status)}`}>
                    {cells.status}
                  </span>
                </td>
                <td className="border-s border-border/20">
                  <ViolationAdvanceStatusCell v={v} convertedAdv={convertedAdv} />
                </td>
                <td className="border-s border-border/20 text-start text-muted-foreground">
                  <span className="block max-w-[260px] truncate" title={cells.notes}>{cells.notes || '—'}</span>
                </td>
                <td className="border-s border-border/20">
                  <div className="flex items-center justify-center gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 px-1.5 text-xs"
                      disabled={!perms.can_edit}
                      onClick={() => openEditViolation(v)}
                    >
                      <Edit size={13} /> تعديل
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 px-1.5 text-xs text-destructive hover:text-destructive"
                      disabled={!perms.can_delete || deletingId === v.id}
                      onClick={() => handleDeleteViolation(v.id)}
                    >
                      <Trash2 size={13} className="text-destructive" /> {deleteViolationButtonLabel(deletingId, v.id)}
                    </Button>
                    <Button
                      size="sm"
                      className="h-7 px-1.5 text-xs gap-1"
                      disabled={!perms.can_edit || convertingId === v.id || convertedAdv}
                      onClick={() => handleConvertToAdvance(v)}
                      title={convertToAdvanceTitle(convertedAdv)}
                    >
                      <CreditCard size={13} />
                      {convertToAdvanceButtonLabel(convertingId, v.id, convertedAdv)}
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {visibleRows.length === 0 && (
          <div className="p-8 text-center text-sm text-muted-foreground">
            لا توجد صفوف مطابقة لفلاتر الأعمدة.
          </div>
        )}
      </div>
    </div>
  );
}
