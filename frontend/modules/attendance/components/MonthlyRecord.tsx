import { BaseInput } from '@shared/components/ui/base-input';
import type React from 'react';
import { memo, useCallback, useDeferredValue, useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, FileText, Search } from "lucide-react";
import { Skeleton } from "@shared/components/ui/skeleton";
import { useLanguage } from "@app/providers/LanguageContext";
import { authQueryUserId, useAuthQueryGate } from "@shared/hooks/useAuthQueryGate";
import attendanceService from "@services/attendanceService";
import { toast } from "@shared/components/ui/sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@shared/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@shared/components/ui/select";
import { Input } from "@shared/components/ui/input";
import { Label } from "@shared/components/ui/label";
import { ResizableTextarea } from "@shared/components/ui/resizable-textarea";
import { Button } from "@shared/components/ui/button";
import { TableStatusPanel } from "@shared/components/ui/table-status-panel";
import { cn } from "@shared/lib/utils";
import { buildAttendanceGridData, filterEmployeesBySearchAndApp, patchAttendanceMonth, type EmployeeGridRow } from "../lib/attendanceDomain";
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { BulkAttendanceDialog } from './BulkAttendanceDialog';
import { dashboardQueryKeys } from '@modules/dashboard/lib/queryKeys';
import { payrollMonthChanged } from '@modules/salaries/lib/payrollFreshness';
import { runSafe } from '@shared/lib/logger';
import { daysInMonth as monthLength, monthBounds } from '@shared/lib/businessMonth';

export type AttendanceStatus = 'present' | 'absent' | 'leave' | 'sick' | 'late' | 'none';

export interface CellData {
  employee_id: string;
  status: AttendanceStatus;
  note: string | null;
  date: string;
  check_in: string | null;
  check_out: string | null;
}

export interface Employee {
  id: string;
  name: string;
}

interface MonthlyRecordProps {
  selectedMonth: number;
  selectedYear: number;
  canEdit: boolean;
  toolbarActions?: React.ReactNode;
}

type StatusVisual = {
  /** Cell tint, used for the day cells and the abbreviation column headers. */
  color: string;
  /** Matching tint for the per-employee total columns, kept in step with `color`. */
  totalColor: string;
  labelKey: string;
  arChar: string;
  enChar: string;
};

/**
 * The single source of truth for how a status looks. The totals columns used to
 * hardcode their own shades (`text-success bg-success/5` against the cells'
 * `text-success bg-success/50`), so the same status was drawn two ways in one
 * row. `present`/`absent`/`leave` now sit on the semantic success/destructive/warning
 * tokens; `sick` and `late` have no semantic token yet and stay on the palette with
 * explicit dark variants (see the deferred design-system note).
 */
const STATUS_LETTER = "text-base font-bold leading-none";

const STATUS_MAP: Record<AttendanceStatus, StatusVisual> = {
  present: {
    color: 'text-success bg-success/10',
    totalColor: 'text-success bg-success/5',
    labelKey: 'present', arChar: 'ح', enChar: 'P',
  },
  absent: {
    color: 'text-destructive bg-destructive/10',
    totalColor: 'text-destructive bg-destructive/5',
    labelKey: 'absent', arChar: 'غ', enChar: 'A',
  },
  leave: {
    color: 'text-warning bg-warning/10',
    totalColor: 'text-warning bg-warning/5',
    labelKey: 'leave', arChar: 'ج', enChar: 'L',
  },
  sick: {
    color: 'text-violet-800 bg-violet-100 dark:text-violet-200 dark:bg-violet-950',
    totalColor: 'text-violet-800 bg-violet-50 dark:text-violet-200 dark:bg-violet-950',
    labelKey: 'sick', arChar: 'م', enChar: 'S',
  },
  late: {
    color: 'text-sky-800 bg-sky-100 dark:text-sky-200 dark:bg-sky-950',
    totalColor: 'text-sky-800 bg-sky-50 dark:text-sky-200 dark:bg-sky-950',
    labelKey: 'late', arChar: 'ت', enChar: 'T',
  },
  none: {
    color: 'text-muted-foreground bg-transparent',
    totalColor: 'text-muted-foreground bg-transparent',
    labelKey: 'unspecified', arChar: '-', enChar: '-',
  },
};

/** Status columns shown as per-employee totals, in display order. */
const SUMMARY_STATUSES = ['present', 'absent', 'leave', 'sick', 'late'] as const;

const SUMMARY_COUNT_KEYS = {
  present: 'presentCount',
  absent: 'absentCount',
  leave: 'leaveCount',
  sick: 'sickCount',
  late: 'lateCount',
} as const satisfies Record<(typeof SUMMARY_STATUSES)[number], string>;

const CellEditorDialog = ({ 
  open, 
  onOpenChange, 
  employeeName, 
  dateStr, 
  initialData, 
  onSave,
  isSaving
}: { 
  open: boolean, 
  onOpenChange: (o: boolean) => void,
  employeeName: string,
  dateStr: string,
  initialData: CellData | null,
  onSave: (data: Partial<CellData>) => void,
  isSaving: boolean
}) => {
  const { t } = useTranslation();
  const { isRTL } = useLanguage();
  const [status, setStatus] = useState<AttendanceStatus>(initialData?.status && initialData.status !== 'none' ? initialData.status : 'present');
  const [note, setNote] = useState(initialData?.note || '');
  const [checkIn, setCheckIn] = useState(initialData?.check_in || '');
  const [checkOut, setCheckOut] = useState(initialData?.check_out || '');
  
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]" dir={isRTL ? 'rtl' : 'ltr'}>
        <DialogHeader>
          <DialogTitle className="text-start leading-relaxed text-foreground">
            {t('editAttendanceFor', { name: employeeName })}
            <div className="text-sm font-normal text-muted-foreground mt-1" dir="ltr">{dateStr}</div>
          </DialogTitle>
        </DialogHeader>
        <div className="grid gap-4 py-4">
          <div className="space-y-2">
            <Label>{t('status')}</Label>
            <Select value={status} onValueChange={(v) => setStatus(v as AttendanceStatus)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="present">{t('present')}</SelectItem>
                <SelectItem value="absent">{t('absent')}</SelectItem>
                <SelectItem value="leave">{t('leave')}</SelectItem>
                <SelectItem value="sick">{t('sick')}</SelectItem>
                <SelectItem value="late">{t('late')}</SelectItem>
                <SelectItem value="none">{t('unspecified')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <BaseInput label={t('checkInTime')} type="time" value={checkIn} onChange={e => setCheckIn(e.target.value)} />
            <BaseInput label={t('checkOutTime')} type="time" value={checkOut} onChange={e => setCheckOut(e.target.value)} />
          </div>
          <ResizableTextarea
            label={t('notes')}
            value={note}
            onChange={e => setNote(e.target.value)}
            placeholder={t('optionalNotePlaceholder')}
            resizeMode="vertical"
            minHeight={70}
          />
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isSaving}>{t('cancel')}</Button>
          <Button onClick={() => onSave({ status, note, check_in: checkIn, check_out: checkOut })} disabled={isSaving}>
            {isSaving ? <Loader2 className="w-4 h-4 animate-spin me-2" aria-hidden /> : null}
            {t('saveRecord')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

interface MonthlyRecordRowProps {
  row: EmployeeGridRow;
  daysArray: number[];
  canEdit: boolean;
  lang: string;
  t: TFunction;
  onEditCell: (cell: { empId: string; empName: string; day: number; record: CellData | null }) => void;
}

/** One employee's line. Memoised: it re-renders only when its own row (or the shared
 *  display inputs) change, not on every keystroke, dialog toggle or sibling edit. */
const MonthlyRecordRow = memo(function MonthlyRecordRow({ row, daysArray, canEdit, lang, t, onEditCell }: Readonly<MonthlyRecordRowProps>) {
  return (
    <tr className="hover:bg-muted/30 transition-colors">
      <th scope="row" className="sticky start-0 z-10 bg-card py-1 px-1.5 text-start border-b border-e border-border font-medium text-foreground">
        <div className="truncate w-full max-w-[140px]" title={row.name}>{row.name}</div>
      </th>
      {daysArray.map(d => {
        const record = row.recordByDay[d];
        const status = record?.status || 'none';
        const config = STATUS_MAP[status];
        const hasNote = !!record?.note;

        // Without an explicit label the button announced only its
        // one-letter abbreviation ("ح"), which says nothing about whose
        // day it is or what the status means.
        const cellLabel = t('dayWithStatus', { name: row.name, day: d, status: t(config.labelKey) });

        return (
          <td key={d} className="p-0.5! border-b border-e border-border relative align-middle">
            <Button variant="ghost" type="button"
              onClick={() => onEditCell({ empId: row.id, empName: row.name, day: d, record: record || null })}
              disabled={!canEdit}
              className={cn(
                "w-full h-8 p-0 rounded-lg [&_svg]:size-2.5 disabled:opacity-100 flex items-center justify-center transition-colors relative hover:bg-muted/80 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset",
                config.color
              )}
              title={cellLabel}
              aria-label={hasNote ? `${cellLabel} — ${t('hasNote')}` : cellLabel}
            >
              <span aria-hidden className={status === 'none' ? "text-xs text-muted-foreground/40" : STATUS_LETTER}>
                {lang === 'ar' ? config.arChar : config.enChar}
              </span>

              {hasNote && (
                <div className="absolute top-0.5 start-0.5 text-primary">
                  <FileText size={10} className="opacity-80" aria-hidden />
                </div>
              )}
            </Button>
          </td>
        );
      })}
      {SUMMARY_STATUSES.map((status) => (
        <td
          key={status}
          className={cn('p-3 text-center border-b border-border font-bold', STATUS_MAP[status].totalColor)}
        >
          {row.summary[SUMMARY_COUNT_KEYS[status]] || '-'}
        </td>
      ))}
    </tr>
  );
});

const EMPTY_GRID: EmployeeGridRow[] = [];
const MONTHLY_RECORD_SKELETON_ROW_KEYS = ['sk-row-1', 'sk-row-2', 'sk-row-3', 'sk-row-4', 'sk-row-5', 'sk-row-6'] as const;

const MonthlyRecord = ({ selectedMonth, selectedYear, canEdit, toolbarActions }: Readonly<MonthlyRecordProps>) => {
  const { isRTL, lang } = useLanguage();
  const { t } = useTranslation();
  const { enabled, userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  const queryClient = useQueryClient();

  const monthStr = String(selectedMonth + 1).padStart(2, "0");
  const monthKey = `${selectedYear}-${monthStr}`;
  const { from: startDate, to: endDate } = monthBounds(monthKey);
  const daysInMonth = monthLength(monthKey);
  const daysArray = useMemo(() => Array.from({ length: daysInMonth }, (_, i) => i + 1), [daysInMonth]);

  const queryKey = ['attendance', 'monthly', uid, selectedYear, selectedMonth] as const;
  const dashboardQueryKey = dashboardQueryKeys.performance(uid, `${selectedYear}-${monthStr}`);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey,
    enabled,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const result = await attendanceService.getMonthlyEmployeesAndAttendance(startDate, endDate);
      const employees = (result.employees || []) as Employee[];
      const attendanceRows = (result.attendanceRows || []) as CellData[];
      return {
        employees,
        attendanceRows,
        apps: result.apps || [],
        employeeApps: result.employeeApps || [],
        // Built here, not at render: a refetch rebuilds every row object, and React Query's
        // structural sharing keeps the previous ones where the content is equal, so memoised
        // rows re-render only for employees whose records changed.
        gridData: buildAttendanceGridData(employees, attendanceRows),
      };
    },
  });

  const [editingCell, setEditingCell] = useState<{
    empId: string;
    empName: string;
    day: number;
    record: CellData | null;
  } | null>(null);

  const [isBulkDialogOpen, setIsBulkDialogOpen] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearch = useDeferredValue(searchQuery);
  const [selectedAppId, setSelectedAppId] = useState<string>('all');

  type MonthCache = NonNullable<typeof data>;
  type SaveContext = { previous: MonthCache | undefined };

  // Saved cells are patched into the cached month instead of refetching the whole month
  // (employees + attendance + orders + apps + assignments) on every save. The month is
  // still marked stale so the next mount re-reads the server copy.
  const patchMonthOptimistically = async (cells: CellData[]): Promise<SaveContext> => {
    await queryClient.cancelQueries({ queryKey });
    const previous = queryClient.getQueryData<MonthCache>(queryKey);
    if (previous) queryClient.setQueryData<MonthCache>(queryKey, patchAttendanceMonth(previous, cells));
    return { previous };
  };
  const rollbackMonthPatch = (context: SaveContext | undefined) => {
    if (context?.previous) queryClient.setQueryData(queryKey, context.previous);
    // A failed batch may have written part of its cells: re-read the server truth.
    queryClient.invalidateQueries({ queryKey });
  };
  const markMonthSaved = () => {
    queryClient.invalidateQueries({ queryKey, refetchType: 'none' });
    queryClient.invalidateQueries({ queryKey: dashboardQueryKey });
    runSafe(payrollMonthChanged(queryClient, uid, monthKey), '[Attendance] payroll freshness update failed');
  };

  const bulkMutation = useMutation({
    mutationFn: async (payloads: Array<CellData>) => {
      if (!canEdit) return;
      const validPayloads = payloads.filter(p => p.status !== 'none') as Array<Omit<CellData, 'status'> & {
        status: Exclude<AttendanceStatus, 'none'>;
      }>;
      const deletePayloads = payloads.filter(p => p.status === 'none');
      
      const promises: Promise<void>[] = [];
      if (validPayloads.length > 0) {
        promises.push(attendanceService.bulkUpsertDailyAttendance(validPayloads));
      }
      for (const del of deletePayloads) {
        promises.push(attendanceService.deleteDailyAttendanceByKeys(del.employee_id, del.date));
      }
      await Promise.all(promises);
    },
    onMutate: (payloads) => (canEdit ? patchMonthOptimistically(payloads) : { previous: undefined }),
    onSuccess: () => {
      toast.success(t('attendanceSaved'), { style: { background: "var(--ds-surface-container)", color: "var(--ds-on-surface)" } });
      markMonthSaved();
      setIsBulkDialogOpen(false);
    },
    onError: (_error, _payloads, context) => {
      rollbackMonthPatch(context);
      toast.error(t('attendanceSaveFailed'), { style: { background: "var(--destructive)", color: "white" } });
    }
  });

  const mutation = useMutation({
    mutationFn: async (payload: {
      employee_id: string;
      date: string;
      status: 'present' | 'absent' | 'leave' | 'sick' | 'late' | 'none';
      check_in: string | null;
      check_out: string | null;
      note: string | null;
    }) => {
      if (!canEdit) return;
      if (payload.status === 'none') {
        await attendanceService.deleteDailyAttendanceByKeys(payload.employee_id, payload.date);
      } else {
        await attendanceService.upsertDailyAttendance({
          employee_id: payload.employee_id,
          date: payload.date,
          status: payload.status,
          check_in: payload.check_in,
          check_out: payload.check_out,
          note: payload.note,
        });
      }
    },
    onMutate: (payload) => (canEdit ? patchMonthOptimistically([payload]) : { previous: undefined }),
    onSuccess: () => {
      toast.success(t('attendanceSaved'), { style: { background: "var(--ds-surface-container)", color: "var(--ds-on-surface)" } });
      markMonthSaved();
      setEditingCell(null);
    },
    onError: (_error, _payload, context) => {
      rollbackMonthPatch(context);
      toast.error(t('attendanceSaveFailed'), { style: { background: "var(--destructive)", color: "white" } });
    }
  });

  const gridData = data?.gridData ?? EMPTY_GRID;

  const filteredGridData = useMemo(() => {
    return filterEmployeesBySearchAndApp(gridData, deferredSearch, selectedAppId, data?.employeeApps ?? []);
  }, [gridData, deferredSearch, selectedAppId, data?.employeeApps]);

  const handleEditCell = useCallback(
    (cell: NonNullable<typeof editingCell>) => setEditingCell(cell),
    [],
  );

  const toolbarActionsRegion = (
    <div className="flex flex-1 flex-wrap justify-end gap-2 sm:flex-none">
      {toolbarActions}
      {canEdit && !isLoading && gridData.length > 0 && (
        <Button onClick={() => setIsBulkDialogOpen(true)} variant="default">
          {t('bulkAttendance')}
        </Button>
      )}
    </div>
  );

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="flex justify-end">{toolbarActionsRegion}</div>
        <div className="flex flex-col sm:flex-row gap-3">
          <Skeleton className="h-10 flex-1 max-w-sm rounded-lg" />
          <Skeleton className="h-10 w-[180px] rounded-lg" />
        </div>
        <div className="rounded-xl border border-border shadow-sm overflow-hidden bg-card p-3 space-y-2">
          <Skeleton className="h-9 w-full rounded-lg" />
          {MONTHLY_RECORD_SKELETON_ROW_KEYS.map((key) => (
            <Skeleton key={key} className="h-10 w-full rounded-lg" />
          ))}
        </div>
      </div>
    );
  }

  // A failed query left `data` undefined, which fell through to the "no data for this
  // month" panel — an error was being reported as an empty month. It now says so, and
  // offers a retry.
  if (isError) {
    return (
      <div className="space-y-4">
        <div className="flex justify-end">{toolbarActionsRegion}</div>
        <div className="rounded-xl border border-border bg-card">
          <TableStatusPanel
            status="error"
            title={t('attendanceMonthlyLoadError')}
            description={t('attendanceMonthlyLoadHint')}
            actionLabel={t('retry')}
            onAction={() => { refetch(); }}
          />
        </div>
      </div>
    );
  }

  if (gridData.length === 0) {
    return (
      <div className="space-y-4">
        <div className="flex justify-end">{toolbarActionsRegion}</div>
        <div className="rounded-xl border border-border bg-card">
          <TableStatusPanel
            status="empty"
            title={t('noDataForMonth')}
            description={t('noDataForMonthHint')}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground w-4 h-4" aria-hidden />
          <Input
            type="search"
            aria-label={t('searchByEmployeeName')}
            placeholder={t('searchByEmployeeName')}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="ps-9"
          />
        </div>
        <Select value={selectedAppId} onValueChange={setSelectedAppId}>
          <SelectTrigger className="w-full sm:w-[180px]" aria-label={t('filterByApplication')}>
            <SelectValue placeholder={t('filterByApplication')} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t('allApplications')}</SelectItem>
            {(data?.apps || []).map((app: { id: string; name: string }) => (
              <SelectItem key={app.id} value={app.id}>{app.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        {toolbarActionsRegion}
      </div>

      <div className="rounded-xl border border-border shadow-sm overflow-hidden bg-card">
        <div className="overflow-x-auto custom-sidebar-scroll pb-2">
          <table className="dense-grid-table w-full [--table-row-height-dense:2.25rem]" dir={isRTL ? "rtl" : "ltr"}>
            <thead>
              <tr>
                <th scope="col" className="sticky start-0 z-20 bg-muted/90 py-3 px-1.5 min-w-[160px] text-start border-b border-e border-border backdrop-blur text-foreground">
                  {t('employeeName')}
                </th>
                {daysArray.map(d => (
                  <th key={d} scope="col" className="py-2 px-1.5 min-w-[32px] text-center border-b border-e border-border bg-muted/40 font-semibold text-muted-foreground">
                    {d}
                  </th>
                ))}
                {SUMMARY_STATUSES.map((status) => (
                  // The visible content is a one-letter abbreviation, so the full status
                  // name is carried by `aria-label` rather than by `title` alone.
                  <th
                    key={status}
                    scope="col"
                    className={cn('p-3 min-w-[45px] text-center border-b border-border font-bold', STATUS_MAP[status].color)}
                    title={t('statusDaysTotal', { status: t(STATUS_MAP[status].labelKey) })}
                    aria-label={t('statusDaysTotal', { status: t(STATUS_MAP[status].labelKey) })}
                  >
                    <span className={STATUS_LETTER}>
                      {lang === 'ar' ? STATUS_MAP[status].arChar : STATUS_MAP[status].enChar}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filteredGridData.length === 0 ? (
                <tr>
                  <td colSpan={daysArray.length + 6} className="p-0">
                    <TableStatusPanel
                      status="empty"
                      title={t('noMatchingEmployees')}
                      description={t('noMatchingEmployeesHint')}
                    />
                  </td>
                </tr>
              ) : (
                filteredGridData.map(row => (
                  <MonthlyRecordRow
                    key={row.id}
                    row={row}
                    daysArray={daysArray}
                    canEdit={canEdit}
                    lang={lang}
                    t={t}
                    onEditCell={handleEditCell}
                  />
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {editingCell && (
        <CellEditorDialog 
          key={`${editingCell.empId}-${editingCell.day}`}
          open={!!editingCell} 
          onOpenChange={(open) => !open && setEditingCell(null)}
          employeeName={editingCell.empName}
          dateStr={`${selectedYear}-${monthStr}-${String(editingCell.day).padStart(2, "0")}`}
          initialData={editingCell.record}
          isSaving={mutation.isPending}
          onSave={(data) => {
             mutation.mutate({
               employee_id: editingCell.empId,
               date: `${selectedYear}-${monthStr}-${String(editingCell.day).padStart(2, "0")}`,
               status: data.status as 'present' | 'absent' | 'leave' | 'sick' | 'late' | 'none',
               check_in: data.check_in || null,
               check_out: data.check_out || null,
               note: data.note || null
             });
          }}
        />
      )}
      {canEdit && isBulkDialogOpen && (
        <BulkAttendanceDialog
          open={isBulkDialogOpen}
          onOpenChange={setIsBulkDialogOpen}
          employees={filteredGridData}
          apps={data?.apps || []}
          employeeApps={data?.employeeApps || []}
          isSaving={bulkMutation.isPending}
          onSave={({ employeeIds, date, status, check_in, check_out, note }) => {
            bulkMutation.mutate(
              employeeIds.map((id) => ({
                employee_id: id,
                date,
                status,
                check_in,
                check_out,
                note,
              }))
            );
          }}
        />
      )}
    </div>
  );
};

export default MonthlyRecord;
