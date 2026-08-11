import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Trash2, UploadCloud, Send, FilterX } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Checkbox } from '@shared/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { toast } from '@shared/components/ui/sonner';
import { violationService } from '@services/violationService';
import { advanceService } from '@services/advanceService';
import { downloadJsonWorkbook } from '@shared/lib/xlsx';
import { getErrorMessage } from '@services/serviceError';
import type { ViolationReviewRow } from '@modules/violations/types/violation.types';
import { ColumnFilterPopover, ColumnTextFilter } from '@shared/components/table/ColumnFilterPopover';
import {
  EMPTY_REVIEW_FILTERS,
  REVIEW_FILTER_COLUMNS,
  filterViolationReviews,
} from '@modules/violations/lib/violationReviewFilters';

type Props = Readonly<{
  canEdit: boolean;
  canDelete: boolean;
  onImport: () => void;
  onTransferred: () => void;
}>;

export function ViolationReviewQueue({ canEdit, canDelete, onImport, onTransferred }: Props) {
  const queryClient = useQueryClient();
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [columnFilters, setColumnFilters] = useState(EMPTY_REVIEW_FILTERS);
  const reviewsQuery = useQuery({
    queryKey: ['violation-review-queue'],
    queryFn: () => violationService.getViolationReviews() as unknown as Promise<ViolationReviewRow[]>,
  });
  const employeesQuery = useQuery({
    queryKey: ['violation-review-employees'],
    queryFn: () => advanceService.getEmployeesForViolationImport(),
  });
  const rows = useMemo(() => reviewsQuery.data ?? [], [reviewsQuery.data]);
  const visibleRows = useMemo(() => filterViolationReviews(rows, columnFilters), [rows, columnFilters]);
  const assignedIds = useMemo(
    () => rows.filter((row) => row.assigned_employee_id).map((row) => row.id),
    [rows],
  );
  const allSelected = visibleRows.length > 0 && visibleRows.every((row) => selectedIds.has(row.id));
  const hasActiveFilters = Object.values(columnFilters).some((term) => term.trim());

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['violation-review-queue'] });
  };

  const toggleAll = (checked: boolean) => {
    setSelectedIds(checked ? new Set(visibleRows.map((row) => row.id)) : new Set());
  };

  const toggleRow = (rowId: string, checked: boolean) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (checked) next.add(rowId); else next.delete(rowId);
      return next;
    });
  };

  const assignEmployee = async (reviewId: string, employeeId: string) => {
    if (!employeeId) return;
    try {
      await violationService.assignViolationReview(reviewId, employeeId);
      await refresh();
    } catch (error) {
      toast.error('تعذّر إسناد المندوب', { description: getErrorMessage(error) });
    }
  };

  const deleteRows = async (ids: string[]) => {
    if (ids.length === 0 || !globalThis.confirm(`حذف ${ids.length} مخالفة من جدول المراجعة؟`)) return;
    setBusy(true);
    try {
      await violationService.deleteViolationReviews(ids);
      setSelectedIds(new Set());
      await refresh();
      toast.success('تم حذف المخالفات المحددة');
    } catch (error) {
      toast.error('تعذّر الحذف', { description: getErrorMessage(error) });
    } finally {
      setBusy(false);
    }
  };

  const transferAssigned = async () => {
    if (assignedIds.length === 0) return;
    setBusy(true);
    try {
      const transferred = await violationService.transferAssignedViolationReviews(assignedIds);
      setSelectedIds(new Set());
      await refresh();
      onTransferred();
      toast.success('تم ترحيل المخالفات المسندة', { description: `${transferred} مخالفة` });
    } catch (error) {
      toast.error('تعذّر الترحيل', { description: getErrorMessage(error) });
    } finally {
      setBusy(false);
    }
  };

  const exportRows = async () => {
    await downloadJsonWorkbook(visibleRows.map((row) => ({
      'رقم المخالفة': row.violation_number ?? '', 'التاريخ': row.incident_date,
      'الوقت': row.violation_time ?? '', 'المدينة': row.violation_city ?? '',
      'المبلغ': Number(row.amount), 'الوصف': row.violation_description ?? '',
      'رقم اللوحة': row.violation_plate_number ?? '', 'ماركة المركبة': row.violation_vehicle_brand ?? '',
      'اسم المندوب': row.employees?.name ?? '', 'ملاحظات': row.note ?? '',
    })), { sheetName: 'استعلام المخالفات', fileName: 'استعلام_المخالفات.xlsx' });
  };

  return (
    <section className="overflow-hidden rounded-lg border border-border/70 bg-card" aria-label="جدول مراجعة المخالفات">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b p-3">
        <div>
          <h2 className="font-semibold">مراجعة وإسناد المخالفات</h2>
          <p className="text-sm text-muted-foreground">يتم ترحيل المخالفات المسندة فقط، وتبقى غير المحسومة هنا.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={onImport} disabled={!canEdit}><UploadCloud size={15} /> استيراد Excel</Button>
          <Button variant="outline" size="sm" onClick={exportRows} disabled={rows.length === 0}><Download size={15} /> تصدير</Button>
          <Button variant="destructive" size="sm" onClick={() => deleteRows([...selectedIds])} disabled={!canDelete || selectedIds.size === 0 || busy}><Trash2 size={15} /> حذف المحدد ({selectedIds.size})</Button>
          <Button size="sm" onClick={transferAssigned} disabled={!canEdit || assignedIds.length === 0 || busy}><Send size={15} /> ترحيل المسند ({assignedIds.length})</Button>
        </div>
      </div>
      {hasActiveFilters && (
        <div className="flex items-center justify-between gap-3 border-b px-3 py-1.5 text-xs">
          <span className="font-medium">{visibleRows.length.toLocaleString('en-US')} من {rows.length.toLocaleString('en-US')} مخالفة</span>
          <Button variant="ghost" size="sm" className="h-7 gap-1.5 text-xs" onClick={() => setColumnFilters(EMPTY_REVIEW_FILTERS)}>
            <FilterX size={13} /> مسح فلاتر الأعمدة
          </Button>
        </div>
      )}
      <div className="max-h-[58vh] overflow-auto">
        <table className="data-table data-table-compact w-full min-w-[1400px]">
          <thead className="sticky top-0 z-20"><tr>
            <th><Checkbox checked={allSelected} onCheckedChange={(value) => toggleAll(value === true)} aria-label="تحديد كل المخالفات الظاهرة" /></th>
            {REVIEW_FILTER_COLUMNS.map((column) => <th key={column.key}>
              <div className="flex items-center justify-center gap-0.5">
                <span>{column.label}</span>
                <ColumnFilterPopover
                  label={column.label}
                  active={Boolean(columnFilters[column.key].trim())}
                  onClear={() => setColumnFilters((current) => ({ ...current, [column.key]: '' }))}
                >
                  <ColumnTextFilter
                    value={columnFilters[column.key]}
                    onChange={(value) => setColumnFilters((current) => ({ ...current, [column.key]: value }))}
                  />
                </ColumnFilterPopover>
              </div>
            </th>)}
          </tr></thead>
          <tbody>{visibleRows.map((row) => <tr key={row.id}>
            <td><Checkbox checked={selectedIds.has(row.id)} onCheckedChange={(value) => toggleRow(row.id, value === true)} aria-label={`تحديد المخالفة ${row.violation_number ?? row.id}`} /></td>
            <td>{row.violation_number ?? '—'}</td><td>{row.incident_date}</td><td>{row.violation_time ?? '—'}</td>
            <td>{row.violation_city ?? '—'}</td><td>{Number(row.amount).toLocaleString('en-US')} ر.س</td>
            <td className="max-w-72 truncate" title={row.violation_description ?? ''}>{row.violation_description ?? '—'}</td>
            <td>{row.violation_plate_number ?? '—'}</td><td>{row.violation_vehicle_brand ?? '—'}</td>
            <td><Select value={row.assigned_employee_id ?? 'unassigned'} onValueChange={(value) => assignEmployee(row.id, value)} disabled={!canEdit}>
              <SelectTrigger className="h-8 min-w-52" aria-label={`المتسبب في المخالفة ${row.violation_number ?? row.id}`}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="unassigned" disabled>غير محدد</SelectItem>
                {(employeesQuery.data ?? []).map((employee) => <SelectItem key={employee.id} value={employee.id}>{employee.name}</SelectItem>)}
              </SelectContent>
            </Select></td>
          </tr>)}</tbody>
        </table>
        {!reviewsQuery.isLoading && visibleRows.length === 0 && <div className="p-10 text-center text-sm text-muted-foreground">
          {rows.length === 0 ? 'لا توجد مخالفات قيد المراجعة.' : 'لا توجد مخالفات مطابقة للفلاتر.'}
        </div>}
      </div>
    </section>
  );
}
