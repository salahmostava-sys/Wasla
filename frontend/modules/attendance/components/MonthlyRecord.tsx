import { BaseInput } from '@shared/components/ui/base-input';
import type React from 'react';
import { useState, useMemo } from 'react';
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
import { cn } from "@shared/lib/utils";
import { buildAttendanceGridData, filterEmployeesBySearchAndApp } from "../lib/attendanceDomain";
import { useTranslation } from 'react-i18next';
import { BulkAttendanceDialog } from './BulkAttendanceDialog';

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

const STATUS_MAP: Record<AttendanceStatus, { color: string; labelKey: string; arChar: string; enChar: string }> = {
  present: { color: 'text-green-700 bg-green-100/50 dark:text-green-300 dark:bg-green-950/40', labelKey: 'present', arChar: 'ح', enChar: 'P' },
  absent: { color: 'text-destructive bg-destructive/10', labelKey: 'absent', arChar: 'غ', enChar: 'A' },
  leave: { color: 'text-yellow-700 bg-yellow-100/50 dark:text-yellow-300 dark:bg-yellow-950/40', labelKey: 'leave', arChar: 'ج', enChar: 'L' },
  sick: { color: 'text-purple-700 bg-purple-100/50 dark:text-purple-300 dark:bg-purple-950/40', labelKey: 'sick', arChar: 'م', enChar: 'S' },
  late: { color: 'text-orange-700 bg-orange-100/50 dark:text-orange-300 dark:bg-orange-950/40', labelKey: 'late', arChar: 'ت', enChar: 'T' },
  none: { color: 'text-muted-foreground bg-transparent', labelKey: 'unspecified', arChar: '-', enChar: '-' }
};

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
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>{t('checkInTime')}</Label>
              <Input type="time" value={checkIn} onChange={e => setCheckIn(e.target.value)} />
            </div>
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
            {isSaving ? <Loader2 className="w-4 h-4 animate-spin ms-2" /> : null}
            {t('saveRecord')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

const MONTHLY_RECORD_SKELETON_ROW_KEYS = ['sk-row-1', 'sk-row-2', 'sk-row-3', 'sk-row-4', 'sk-row-5', 'sk-row-6'] as const;

const MonthlyRecord = ({ selectedMonth, selectedYear, canEdit, toolbarActions }: Readonly<MonthlyRecordProps>) => {
  const { isRTL, lang } = useLanguage();
  const { t } = useTranslation();
  const { enabled, userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  const queryClient = useQueryClient();

  const monthStr = String(selectedMonth + 1).padStart(2, "0");
  const startDate = `${selectedYear}-${monthStr}-01`;
  const daysInMonth = new Date(selectedYear, selectedMonth + 1, 0).getDate();
  const endDate = `${selectedYear}-${monthStr}-${String(daysInMonth).padStart(2, "0")}`;
  const daysArray = useMemo(() => Array.from({ length: daysInMonth }, (_, i) => i + 1), [daysInMonth]);

  const queryKey = ['attendance', 'monthly', uid, selectedYear, selectedMonth] as const;
  const dashboardQueryKey = ['performance-dashboard', uid, `${selectedYear}-${monthStr}`] as const;

  const { data, isLoading } = useQuery({
    queryKey,
    enabled,
    staleTime: 60_000,
    queryFn: async () => {
      const result = await attendanceService.getMonthlyEmployeesAndAttendance(startDate, endDate);
      return {
        employees: result.employees || [],
        attendanceRows: result.attendanceRows || [],
        apps: result.apps || [],
        employeeApps: result.employeeApps || [],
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
  const [selectedAppId, setSelectedAppId] = useState<string>('all');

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
    onSuccess: () => {
      toast.success(t('attendanceSaved') || 'تم حفظ الحضور', { style: { background: "var(--ds-surface-container)", color: "var(--ds-on-surface)" } });
      queryClient.invalidateQueries({ queryKey });
      queryClient.invalidateQueries({ queryKey: dashboardQueryKey });
      setIsBulkDialogOpen(false);
    },
    onError: () => {
      toast.error(t('attendanceSaveFailed') || 'حدث خطأ أثناء الحفظ', { style: { background: "var(--destructive)", color: "white" } });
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
    onSuccess: () => {
      toast.success(t('attendanceSaved'), { style: { background: "var(--ds-surface-container)", color: "var(--ds-on-surface)" } });
      queryClient.invalidateQueries({ queryKey });
      queryClient.invalidateQueries({ queryKey: dashboardQueryKey });
      setEditingCell(null);
    },
    onError: () => {
      toast.error(t('attendanceSaveFailed'), { style: { background: "var(--destructive)", color: "white" } });
    }
  });

  const gridData = useMemo(() => {
    const employees = (data?.employees ?? []) as Employee[];
    const attendanceRows = (data?.attendanceRows ?? []) as CellData[];
    return buildAttendanceGridData(employees, attendanceRows);
  }, [data]);

  const filteredGridData = useMemo(() => {
    return filterEmployeesBySearchAndApp(gridData, searchQuery, selectedAppId, data?.employeeApps ?? []);
  }, [gridData, searchQuery, selectedAppId, data?.employeeApps]);

  const toolbarActionsRegion = (
    <div className="flex flex-1 flex-wrap justify-end gap-2 sm:flex-none">
      {toolbarActions}
      {canEdit && !isLoading && gridData.length > 0 && (
        <Button onClick={() => setIsBulkDialogOpen(true)} variant="default">
          {t('bulkAttendance') || 'حضور جماعي'}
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

  if (gridData.length === 0) {
    return (
      <div className="space-y-4">
        <div className="flex justify-end">{toolbarActionsRegion}</div>
        <div className="flex items-center justify-center p-12 text-muted-foreground bg-card rounded-xl border border-border">
          {t('noDataForMonth')}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground w-4 h-4" />
          <Input
            placeholder={t('searchByEmployeeName')}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="ps-9"
          />
        </div>
        <Select value={selectedAppId} onValueChange={setSelectedAppId}>
          <SelectTrigger className="w-[180px]">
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
          <table className="dense-grid-table w-full" dir={isRTL ? "rtl" : "ltr"}>
            <thead>
              <tr>
                <th className="sticky start-0 z-20 bg-muted/90 p-3 min-w-[160px] text-start border-b border-e border-border backdrop-blur shadow-[1px_0_0_hsl(var(--border))] text-foreground">
                  {t('employeeName')}
                </th>
                {daysArray.map(d => (
                  <th key={d} className="p-2 min-w-[36px] text-center border-b border-l border-border bg-muted/40 font-semibold text-muted-foreground">
                    {d}
                  </th>
                ))}
                {(['present', 'absent', 'leave', 'sick', 'late'] as const).map((status) => (
                  <th key={status} className={cn('p-3 min-w-[45px] text-center border-b border-border font-bold', STATUS_MAP[status].color)} title={t(STATUS_MAP[status].labelKey)}>
                    {lang === 'ar' ? STATUS_MAP[status].arChar : STATUS_MAP[status].enChar}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filteredGridData.length === 0 ? (
                <tr>
                  <td colSpan={daysArray.length + 6} className="p-8 text-center text-muted-foreground">
                    {t('noMatchingEmployees')}
                  </td>
                </tr>
              ) : (
                filteredGridData.map(row => (
                  <tr key={row.id} className="hover:bg-muted/30 transition-colors">
                    <td className="sticky start-0 z-10 bg-card p-3 text-start border-b border-e border-border font-medium shadow-[1px_0_0_hsl(var(--border))] text-foreground">
                      <div className="truncate w-full max-w-[140px]" title={row.name}>{row.name}</div>
                    </td>
                    {daysArray.map(d => {
                      const record = row.recordByDay[d];
                      const status = record?.status || 'none';
                      const config = STATUS_MAP[status];
                      const hasNote = !!record?.note;

                      return (
                        <td key={d} className="p-0 border-b border-l border-border relative align-middle">
                          <Button variant="ghost" type="button"
                            onClick={() => setEditingCell({ empId: row.id, empName: row.name, day: d, record: record || null })}
                            disabled={!canEdit}
                            className={cn(
                              "w-full h-[40px] flex items-center justify-center transition-colors relative hover:bg-muted/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset",
                              config.color
                            )}
                            title={t('dayWithStatus', { name: row.name, day: d, status: t(config.labelKey) })}
                          >
                            <span className={cn("font-bold text-xs", status === 'none' && "text-muted-foreground/30")}>
                              {lang === 'ar' ? config.arChar : config.enChar}
                            </span>
                            
                            {hasNote && (
                              <div className="absolute top-0.5 start-0.5 text-primary">
                                <FileText size={10} className="opacity-80" />
                              </div>
                            )}
                          </Button>
                        </td>
                      );
                    })}
                    <td className="p-3 text-center border-b border-border font-bold text-green-600 bg-green-500/5 dark:text-green-300">{row.summary.presentCount || '-'}</td>
                    <td className="p-3 text-center border-b border-border font-bold text-destructive bg-destructive/5">{row.summary.absentCount || '-'}</td>
                    <td className="p-3 text-center border-b border-border font-bold text-yellow-600 bg-yellow-500/5 dark:text-yellow-300">{row.summary.leaveCount || '-'}</td>
                    <td className="p-3 text-center border-b border-border font-bold text-purple-600 bg-purple-500/5 dark:text-purple-300">{row.summary.sickCount || '-'}</td>
                    <td className="p-3 text-center border-b border-border font-bold text-orange-600 bg-orange-500/5 dark:text-orange-300">{row.summary.lateCount || '-'}</td>
                  </tr>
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
