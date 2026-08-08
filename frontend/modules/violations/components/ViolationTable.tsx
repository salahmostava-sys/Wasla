import { useMemo, useState } from 'react';
import { Button } from '@shared/components/ui/button';
import { CheckCircle2, Edit, Trash2, CreditCard, FilterX } from 'lucide-react';
import { sortArrowOrNeutral } from '@shared/lib/sortTableIndicators';
import { ColumnFilterPopover, ColumnTextFilter } from '@shared/components/table/ColumnFilterPopover';
import type { ViolationRecord, ViolationSortFieldKey } from '@modules/violations/types/violation.types';
import { ViolationAdvanceStatusCell } from '@modules/violations/components/ViolationAdvanceStatusCell';
import { parseViolationNote } from '@modules/violations/lib/violationNote';
import {
  violationApprovalStatusLabel,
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
}>;

/** Columns that can be filtered. Each maps to the text actually rendered in that cell. */
type ColumnKey =
  | 'number' | 'incident_date' | 'time' | 'city' | 'amount' | 'description'
  | 'plate' | 'brand' | 'employee_name' | 'status' | 'advance' | 'notes';

type ColumnDef = {
  key: ColumnKey;
  label: string;
  /** Only set where the parent hook already knows how to sort by that field. */
  sortField?: ViolationSortFieldKey;
  className?: string;
};

/** Ordered to match the official violations report. */
const COLUMNS: ColumnDef[] = [
  { key: 'number', label: 'الرقم', className: 'min-w-[120px]' },
  { key: 'incident_date', label: 'التاريخ', sortField: 'incident_date', className: 'min-w-[105px]' },
  { key: 'time', label: 'الوقت', className: 'min-w-[70px]' },
  { key: 'city', label: 'المدينة', className: 'min-w-[85px]' },
  { key: 'amount', label: 'المبلغ', sortField: 'amount', className: 'min-w-[95px]' },
  { key: 'description', label: 'الوصف', sortField: 'violation_details', className: 'min-w-[240px]' },
  { key: 'plate', label: 'رقم اللوحة', className: 'min-w-[110px]' },
  { key: 'brand', label: 'ماركة المركبة', className: 'min-w-[110px]' },
  { key: 'employee_name', label: 'اسم المندوب', sortField: 'employee_name', className: 'min-w-[140px]' },
  { key: 'status', label: 'الحالة', sortField: 'status', className: 'min-w-[105px]' },
  { key: 'advance', label: 'حالة السلفة', sortField: 'advance_status', className: 'min-w-[125px]' },
  { key: 'notes', label: 'ملاحظات', className: 'min-w-[130px]' },
];

const EMPTY_FILTERS: Record<ColumnKey, string> = {
  number: '', incident_date: '', time: '', city: '', amount: '', description: '',
  plate: '', brand: '', employee_name: '', status: '', advance: '', notes: '',
};

/**
 * The text each cell shows, so a column filter matches exactly what the user reads —
 * typing "موافَق" filters the status column even though the stored value is "approved".
 *
 * Imported rows carry the report fields as real columns; rows created through the manual
 * form (and everything predating those columns) only have them packed into the note, so
 * the plate/city/notes fall back to parsing it.
 */
function buildCellText(v: ViolationRecord, convertedAdv: boolean): Record<ColumnKey, string> {
  const parsed = parseViolationNote(v.violation_details);
  const description = v.violation_description ?? '';
  return {
    number: v.violation_number ?? '',
    incident_date: v.incident_date ?? '',
    time: v.violation_time ?? '',
    city: v.violation_city ?? parsed.city ?? '',
    amount: v.amount?.toLocaleString('en-US') ?? '',
    // Without an imported description the old free-text note is the closest thing to one.
    description: description || parsed.remainder,
    plate: v.violation_plate_number ?? parsed.plateNumber ?? '',
    brand: v.violation_vehicle_brand ?? '',
    employee_name: v.employee_name ?? '',
    status: violationApprovalStatusLabel(v.status),
    advance: convertedAdv ? 'محوّلة إلى سلفة' : 'غير محوّلة',
    // Avoid printing the same text twice when it already filled the description column.
    notes: description ? parsed.remainder : '',
  };
}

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
}: Readonly<ViolationTableProps>) {
  const [columnFilters, setColumnFilters] = useState<Record<ColumnKey, string>>(EMPTY_FILTERS);

  const rows = useMemo(
    () => filteredSortedViolations.map((v) => {
      const convertedAdv = isViolationConvertedToAdvance(v);
      return { violation: v, convertedAdv, cells: buildCellText(v, convertedAdv) };
    }),
    [filteredSortedViolations, isViolationConvertedToAdvance],
  );

  const visibleRows = useMemo(() => {
    const active = Object.entries(columnFilters).filter(([, term]) => term.trim());
    if (active.length === 0) return rows;
    return rows.filter((row) => active.every(([key, term]) => (
      row.cells[key as ColumnKey].toLocaleLowerCase().includes(term.trim().toLocaleLowerCase())
    )));
  }, [rows, columnFilters]);

  const hasActiveFilters = Object.values(columnFilters).some((term) => term.trim());
  const setFilter = (key: ColumnKey, value: string) =>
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
            onClick={() => setColumnFilters(EMPTY_FILTERS)}
          >
            <FilterX size={13} /> مسح فلاتر الأعمدة
          </Button>
        </div>
      )}

      <div className="overflow-x-auto max-h-[65vh]">
        <table className="data-table data-table-compact w-full min-w-[1500px]">
          <thead className="sticky top-0 z-20">
            <tr>
              {COLUMNS.map((col) => (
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
                <td className="border-s border-border/20 whitespace-nowrap font-mono text-xs">{cells.number || '—'}</td>
                <td className="border-s border-border/20 whitespace-nowrap font-mono">{cells.incident_date || '—'}</td>
                <td className="border-s border-border/20 whitespace-nowrap font-mono">{cells.time || '—'}</td>
                <td className="border-s border-border/20 whitespace-nowrap">{cells.city || '—'}</td>
                <td className="border-s border-border/20 whitespace-nowrap font-mono font-medium">
                  {cells.amount ? `${cells.amount} ر.س` : '—'}
                </td>
                <td className="border-s border-border/20 text-start">
                  <span className="block max-w-[320px] truncate" title={cells.description}>{cells.description || '—'}</span>
                </td>
                <td className="border-s border-border/20 whitespace-nowrap font-mono">{cells.plate || '—'}</td>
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
