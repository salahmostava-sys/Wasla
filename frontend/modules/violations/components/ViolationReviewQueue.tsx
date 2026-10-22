import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DestructiveConfirmDialog } from '@shared/components/DestructiveConfirmDialog';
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
import type {
  ViolationReviewDisplayRow,
  ViolationReviewRow,
} from '@modules/violations/types/violation.types';
import { ColumnFilterPopover, ColumnTextFilter } from '@shared/components/table/ColumnFilterPopover';
import {
  EMPTY_REVIEW_FILTERS,
  REVIEW_FILTER_COLUMNS,
  filterViolationReviews,
  reviewLessorText,
} from '@modules/violations/lib/violationReviewFilters';
import { buildRentalPlateLookup, matchRentalPlate } from '@modules/violations/lib/rentalPlates';
import { authQueryUserId, useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { violationQueryKeys } from '@shared/lib/queryKeys/violations';
import { useTl } from '@app/i18n/literals';
import { TableStatusPanel } from '@shared/components/ui/table-status-panel';

const LESSOR_OPTION_VALUE = '__lessor__';

const usesAutomaticLessor = (row: ViolationReviewDisplayRow) => Boolean(
  row.rental_lessor_name && !row.charged_lessor_name && row.assignment_source !== 'manual',
);

type Props = Readonly<{
  canEdit: boolean;
  canDelete: boolean;
  onImport: () => void;
  onTransferred: () => void;
}>;

/**
 * Marks "bill the lessor" in the culprit dropdown.
 *
 * Deliberately not a uuid: the dropdown otherwise holds employee ids, and a lessor
 * has no row of its own, so the sentinel is what keeps the two apart.
 */
export function ViolationReviewQueue({ canEdit, canDelete, onImport, onTransferred }: Props) {
  const tl = useTl();
  const queryClient = useQueryClient();
  const { userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [deleteIds, setDeleteIds] = useState<string[]>([]);
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [columnFilters, setColumnFilters] = useState(EMPTY_REVIEW_FILTERS);
  const reviewsQuery = useQuery({
    queryKey: violationQueryKeys.reviewQueue(uid),
    queryFn: () => violationService.getViolationReviews() as unknown as Promise<ViolationReviewRow[]>,
  });
  const employeesQuery = useQuery({
    queryKey: violationQueryKeys.reviewEmployees(uid),
    queryFn: () => advanceService.getEmployeesForViolationImport(),
  });
  // The report identifies the vehicle, and a rented one is billed to its lessor
  // rather than deducted from a rider — so the queue has to say which plates those
  // are before anyone picks a culprit.
  const rentalPlatesQuery = useQuery({
    queryKey: violationQueryKeys.reviewRentalPlates(uid),
    queryFn: () => violationService.getRentalVehiclePlates(),
    staleTime: 5 * 60_000,
  });
  const rows = useMemo<ViolationReviewDisplayRow[]>(() => {
    const lookup = buildRentalPlateLookup(rentalPlatesQuery.data ?? []);
    return (reviewsQuery.data ?? []).map((row) => {
      const rental = matchRentalPlate(row.violation_plate_number, row.incident_date, lookup);
      return {
        ...row,
        is_rental_vehicle: rental.isRental,
        rental_lessor_name: rental.lessorName || null,
      };
    });
  }, [reviewsQuery.data, rentalPlatesQuery.data]);
  const visibleRows = useMemo(() => filterViolationReviews(rows, columnFilters), [rows, columnFilters]);
  // A ticket routed to a lessor is just as ready to transfer as one assigned to a
  // rider — leaving it out would strand every rental charge in the queue.
  const assignedIds = useMemo(
    () => rows
      .filter((row) => row.assigned_employee_id || row.charged_lessor_name || (row.is_rental_vehicle && row.rental_lessor_name))
      .map((row) => row.id),
    [rows],
  );
  const allSelected = visibleRows.length > 0 && visibleRows.every((row) => selectedIds.has(row.id));
  const hasActiveFilters = Object.values(columnFilters).some((term) => term.trim());

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: violationQueryKeys.reviewQueue(uid) });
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

  /**
   * One control sets the charged party, because a ticket has exactly one.
   *
   * The lessor option carries the sentinel value rather than an id — the lessor is a
   * name on the vehicle, not a row in employees — and picking either side clears the
   * other, which is what the database constraint requires.
   */
  const setChargedParty = async (row: ViolationReviewDisplayRow, value: string) => {
    if (!value || value === 'unassigned') return;
    try {
      if (value === LESSOR_OPTION_VALUE) {
        if (!row.rental_lessor_name) {
          toast.error(tl('لا يمكن التحميل على التأجير'), {
            description: tl('المركبة مسجلة إيجار بدون اسم الشركة المأجرة. أضف الاسم في بيانات المركبة أولاً.'),
          });
          return;
        }
        await violationService.chargeViolationReviewToLessor(row.id, row.rental_lessor_name);
      } else {
        await violationService.assignViolationReview(row.id, value);
      }
      await refresh();
    } catch (error) {
      toast.error(tl('تعذّر تحديد المتسبب'), { description: getErrorMessage(error) });
    }
  };

  const deleteRows = async (ids: string[]) => {
    if (ids.length === 0) return;
    setBusy(true);
    try {
      await violationService.deleteViolationReviews(ids);
      setSelectedIds(new Set());
      await refresh();
      toast.success(tl('تم حذف المخالفات المحددة'));
    } catch (error) {
      toast.error(tl('تعذّر الحذف'), { description: getErrorMessage(error) });
    } finally {
      setBusy(false);
      setDeleteIds([]);
    }
  };

  const transferAssigned = async () => {
    if (assignedIds.length === 0) return;
    setBusy(true);
    try {
      await Promise.all(rows
        .filter(usesAutomaticLessor)
        .map((row) => violationService.chargeViolationReviewToLessor(row.id, row.rental_lessor_name!)));
      const transferred = await violationService.transferAssignedViolationReviews(assignedIds);
      setSelectedIds(new Set());
      await refresh();
      onTransferred();
      toast.success(tl('تم ترحيل المخالفات المسندة'), { description: tl('{{transferred}} مخالفة', { transferred }) });
    } catch (error) {
      toast.error(tl('تعذّر الترحيل'), { description: getErrorMessage(error) });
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
      'الشركة المأجرة': reviewLessorText(row),
      'اسم المندوب': row.employees?.name ?? '', 'ملاحظات': row.note ?? '',
    })), { sheetName: 'استعلام المخالفات', fileName: 'استعلام_المخالفات.xlsx' });
  };

  return (
    <section className="overflow-hidden rounded-lg border border-border/70 bg-card" aria-label={tl('جدول مراجعة المخالفات')}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b p-3">
        <div>
          <h2 className="font-semibold">{tl('مراجعة وإسناد المخالفات')}</h2>
          <p className="text-sm text-muted-foreground">{tl('يتم ترحيل المخالفات المسندة فقط، وتبقى غير المحسومة هنا.')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={onImport} disabled={!canEdit}><UploadCloud size={15} />{' '}{tl('استيراد Excel')}</Button>
          <Button variant="outline" size="sm" onClick={exportRows} disabled={rows.length === 0}><Download size={15} />{' '}{tl('تصدير')}</Button>
          <Button variant="destructive" size="sm" onClick={() => setDeleteIds([...selectedIds])} disabled={!canDelete || selectedIds.size === 0 || busy}><Trash2 size={15} />{' '}{tl('حذف المحدد ({{size}})', { size: selectedIds.size })}</Button>
          <Button size="sm" onClick={transferAssigned} disabled={!canEdit || assignedIds.length === 0 || busy}><Send size={15} />{' '}{tl('ترحيل المسند ({{assignedIdsCount}})', { assignedIdsCount: assignedIds.length })}</Button>
        </div>
      </div>
      {hasActiveFilters && (
        <div className="flex items-center justify-between gap-3 border-b px-3 py-1.5 text-xs">
          <span className="font-medium">{tl('{{value}} من {{value2}} مخالفة', { value: visibleRows.length.toLocaleString('en-US'), value2: rows.length.toLocaleString('en-US') })}</span>
          <Button variant="ghost" size="sm" className="h-7 gap-1.5 text-xs" onClick={() => setColumnFilters(EMPTY_REVIEW_FILTERS)}>
            <FilterX size={13} />{' '}{tl('مسح فلاتر الأعمدة')}
          </Button>
        </div>
      )}
      <div className="max-h-[58vh] overflow-auto">
        <table className="data-table data-table-compact w-full min-w-[1400px]">
          <thead className="sticky top-0 z-20"><tr>
            <th><Checkbox checked={allSelected} onCheckedChange={(value) => toggleAll(value === true)} aria-label={tl('تحديد كل المخالفات الظاهرة')} /></th>
            {REVIEW_FILTER_COLUMNS.filter((column) => column.key !== 'lessor').map((column) => <th key={column.key}>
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
            <td><Checkbox checked={selectedIds.has(row.id)} onCheckedChange={(value) => toggleRow(row.id, value === true)} aria-label={tl('تحديد المخالفة {{value}}', { value: row.violation_number ?? row.id })} /></td>
            <td>{row.violation_number ?? '—'}</td><td>{row.incident_date}</td><td>{row.violation_time ?? '—'}</td>
            <td>{row.violation_city ?? '—'}</td><td>{tl('{{value}} ر.س', { value: Number(row.amount).toLocaleString('en-US') })}</td>
            <td className="max-w-72 truncate" title={row.violation_description ?? ''}>{row.violation_description ?? '—'}</td>
            <td>{row.violation_plate_number ?? '—'}</td><td>{row.violation_vehicle_brand ?? '—'}</td>
            <td><Select
              value={row.charged_lessor_name || usesAutomaticLessor(row)
                ? LESSOR_OPTION_VALUE
                : (row.assigned_employee_id ?? 'unassigned')}
              onValueChange={(value) => setChargedParty(row, value)}
              disabled={!canEdit}
            >
              <SelectTrigger className="h-8 min-w-52" aria-label={tl('المتسبب في المخالفة {{value}}', { value: row.violation_number ?? row.id })}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="unassigned" disabled>{tl('غير محدد')}</SelectItem>
                {/* Offered only for a rented plate: charging an owned vehicle to a
                    lessor would invent a debtor. */}
                {row.is_rental_vehicle && (
                  <SelectItem value={LESSOR_OPTION_VALUE}>
                    {tl('التأجير — {{value}}', { value: row.rental_lessor_name ?? 'الشركة غير مسجلة' })}
                  </SelectItem>
                )}
                {(employeesQuery.data ?? []).map((employee) => <SelectItem key={employee.id} value={employee.id}>{employee.name}</SelectItem>)}
              </SelectContent>
            </Select></td>
          </tr>)}</tbody>
        </table>
        {!reviewsQuery.isLoading && visibleRows.length === 0 && (
          <TableStatusPanel
            status="empty"
            title={rows.length === 0 ? tl('لا توجد مخالفات قيد المراجعة.') : tl('لا توجد مخالفات مطابقة للفلاتر.')}
            description={rows.length === 0 ? tl('عند استيراد مخالفات تحتاج مراجعة تظهر هنا.') : tl('غيّر الفلاتر لعرض مخالفات أخرى.')}
          />
        )}
      </div>
      <DestructiveConfirmDialog
        open={deleteIds.length > 0}
        title={t('confirmReviewDeleteTitle')}
        description={t('confirmReviewDeleteDescription', { count: deleteIds.length })}
        confirmLabel={t('confirmDeleteAction')}
        pending={busy}
        onOpenChange={(open) => { if (!open && !busy) setDeleteIds([]); }}
        onConfirm={() => void deleteRows(deleteIds)}
      />
    </section>
  );
}
