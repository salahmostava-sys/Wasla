import type React from 'react';
import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CalendarDays } from 'lucide-react';
import { FileActionsMenu } from '@shared/components/table/FileActionsMenu';
import MonthlyRecord from '@modules/attendance/components/MonthlyRecord';
import PendingAttendanceRequestsBanner from '@modules/attendance/components/PendingAttendanceRequestsBanner';
import { useLanguage } from '@app/providers/LanguageContext';
import { useTranslation } from 'react-i18next';
import { downloadAoaWorkbook, readExcelMatrix } from '@shared/lib/xlsx';
import { printHtmlTable } from '@shared/lib/printTable';
import { PageHeader } from '@shared/components/layout/PageScaffold';
import attendanceService from '@services/attendanceService';
import { useToast } from '@shared/hooks/use-toast';
import { useAuthQueryGate, authQueryUserId } from '@shared/hooks/useAuthQueryGate';
import { payrollChangedForAllMonths, payrollMonthChanged } from '@modules/salaries/lib/payrollFreshness';
import { useTemporalContext } from '@app/providers/TemporalContext';
import { usePermissions } from '@shared/hooks/usePermissions';
import { buildAttendanceMatrixSheetData, parseAttendanceImportMatrix } from '@modules/attendance/lib/attendanceDomain';
import { daysInMonth as monthLength, monthBounds } from '@shared/lib/businessMonth';
import { ARABIC_LOCALE } from '@shared/lib/formatters';
import { getErrorMessage } from '@services/serviceError';
import { logError } from '@shared/lib/logger';

const Attendance = () => {
  const { userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  const queryClient = useQueryClient();
  const { isRTL, lang } = useLanguage();
  const { t } = useTranslation();
  const { selectedMonth: globalMonth } = useTemporalContext();
  const monthlyTableRef = useRef<HTMLDivElement>(null);
  const { toast } = useToast();
  const { permissions } = usePermissions('attendance');
  const [importing, setImporting] = useState(false);

  // Selected date is derived from Global Temporal Context (YYYY-MM)
  const [yearStr, monthStr] = globalMonth.split('-');
  const selectedYear = yearStr;
  const selectedMonth = String(Number(monthStr) - 1); // 0-indexed for components
  const monthNumberStr = String(Number(monthStr)).padStart(2, '0');
  const monthLabel = new Intl.DateTimeFormat(lang === 'ar' ? ARABIC_LOCALE : 'en-US', {
    month: 'long',
  }).format(new Date(Number(selectedYear), Number(selectedMonth), 1));

  const getMonthlyAttendanceData = async () => {
    const { from: startDate, to: endDate } = monthBounds(globalMonth);
    const daysInMonth = monthLength(globalMonth);
    const result = await attendanceService.getMonthlyEmployeesAndAttendance(startDate, endDate);
    return {
      employees: result.employees || [],
      attendanceRows: result.attendanceRows || [],
      daysInMonth,
    };
  };

  const handleExportAttendance = async () => {
    try {
      toast({ title: t('downloading') });
      const { employees, attendanceRows, daysInMonth } = await getMonthlyAttendanceData();
      const sheetData = buildAttendanceMatrixSheetData(employees, attendanceRows, daysInMonth, false);
      await downloadAoaWorkbook(sheetData, { sheetName: t('attendance'), fileName: `attendance_${selectedYear}-${monthNumberStr}.xlsx` });
      toast({ title: t('exportSuccess') });
    } catch {
      toast({ title: t('exportFailed'), description: t('attendanceExportLoadFailed'), variant: 'destructive' });
    }
  };

  const handleAttendanceTemplate = async () => {
    try {
      toast({ title: t('downloading') });
      const { employees, daysInMonth } = await getMonthlyAttendanceData();
      const sheetData = buildAttendanceMatrixSheetData(employees, [], daysInMonth, true);
      await downloadAoaWorkbook(sheetData, { sheetName: t('template'), fileName: `template_attendance_${selectedYear}-${monthNumberStr}.xlsx` });
      toast({ title: t('downloadSuccess') });
    } catch {
      toast({ title: t('exportFailed'), variant: 'destructive' });
    }
  };

  async function readAttendanceRows(file: File) {
    const data = await file.arrayBuffer();
    const json = await readExcelMatrix(data);

    if (json.length === 0) {
      toast({ title: t('emptyFile'), description: t('noDataAfterHeader'), variant: 'destructive' });
      return null;
    }

    const daysInMonth = monthLength(globalMonth);
    const invalidRows: Array<{ row: number; column: number; value: string }> = [];
    const parsedRecords = parseAttendanceImportMatrix(json as (string | number | null | undefined)[][], selectedYear, monthNumberStr, daysInMonth, invalidRows);

    if (parsedRecords.length === 0 && invalidRows.length === 0) {
      toast({ title: t('emptyFile'), description: t('noDataAfterHeader'), variant: 'destructive' });
      return null;
    }
    return { invalidRows, parsedRecords };
  }

  async function employeeNameIndex() {
    const employeesData = await attendanceService.getDailyAttendanceBase();
    const employees = employeesData.employees as Array<{ id: string; name: string }>;
    const nameToId = new Map<string, string | null>();
    for (const emp of employees) {
      for (const name of [emp.name.trim(), emp.name.trim().replaceAll(/\s+/g, ' ')]) {
        const existing = nameToId.get(name);
        nameToId.set(name, existing && existing !== emp.id ? null : emp.id);
      }
    }
    return nameToId;
  }

  function planAttendanceChanges(parsedRecords: ReturnType<typeof parseAttendanceImportMatrix>, nameToId: Map<string, string | null>) {
    const validPayloads: Array<{
      employee_id: string;
      date: string;
      status: 'present' | 'absent' | 'leave' | 'sick' | 'late';
    }> = [];

    const deletePayloads: Array<{ employee_id: string; date: string }> = [];
    const unmatchedNames = new Set<string>();

    for (const rec of parsedRecords) {
      const empId = nameToId.get(rec.employeeName.trim().replaceAll(/\s+/g, ' ')) ?? nameToId.get(rec.employeeName.trim());
      if (!empId) {
        unmatchedNames.add(rec.employeeName);
        continue;
      }

      if (rec.status === 'none') {
        deletePayloads.push({ employee_id: empId, date: rec.date });
      } else {
        validPayloads.push({
          employee_id: empId,
          date: rec.date,
          status: rec.status,
        });
      }
    }
    return { validPayloads, deletePayloads, unmatchedNames };
  }

  async function applyAttendanceChanges({ validPayloads, deletePayloads }: ReturnType<typeof planAttendanceChanges>) {
    // Chunk upserts in batches of 500
    const BATCH_SIZE = 500;
    for (let i = 0; i < validPayloads.length; i += BATCH_SIZE) {
      const batch = validPayloads.slice(i, i + BATCH_SIZE);
      await attendanceService.importAttendanceStatuses(batch);
    }

    const DELETE_CONCURRENCY = 10;
    for (let i = 0; i < deletePayloads.length; i += DELETE_CONCURRENCY) {
      const batch = deletePayloads.slice(i, i + DELETE_CONCURRENCY);
      await Promise.all(
        batch.map((del) => attendanceService.deleteDailyAttendanceByKeys(del.employee_id, del.date)),
      );
    }
  }

  function describeImport(imported: number, failed: number, uniqueUnmatched: string[], invalidRows: Array<{ row: number; column: number; value: string }>) {
    const summary = t('attendanceImportSummary', { success: imported, failed });
    let description = summary;
    if (uniqueUnmatched.length > 0) {
      const hiddenCount = uniqueUnmatched.length - 5;
      const more = hiddenCount > 0 ? t('moreNames', { count: hiddenCount }) : '';
      description = t('unmatchedEmployeeNames', {
        summary,
        names: uniqueUnmatched.slice(0, 5).join(', '),
        more,
      });
    }

    if (invalidRows.length > 0) {
      const locations = invalidRows.slice(0, 5).map(({ row, column, value }) => `${row}:${column} (${value})`).join(', ');
      const moreInvalid = invalidRows.length > 5 ? ` (+${invalidRows.length - 5})` : '';
      description += ` — ${t('invalidRows')}: ${locations}${moreInvalid}`;
    }
    return description;
  }

  async function importFile(file: File) {
    const rows = await readAttendanceRows(file);
    if (!rows) return;
    const { invalidRows, parsedRecords } = rows;
    const changes = planAttendanceChanges(parsedRecords, await employeeNameIndex());
    await applyAttendanceChanges(changes);
    const { validPayloads, unmatchedNames } = changes;
    const imported = validPayloads.length;
    const failed = unmatchedNames.size + invalidRows.length;
    const uniqueUnmatched = [...unmatchedNames];

    await queryClient.invalidateQueries({ queryKey: ['attendance', 'monthly', uid, selectedYear, selectedMonth] });
    await payrollMonthChanged(queryClient, uid, globalMonth);
    const description = describeImport(imported, failed, uniqueUnmatched, invalidRows);
    toast({
      title: t('importCompleted'),
      description,
      variant: failed > 0 ? 'destructive' : 'default',
    });
  }

  const handleImportAttendance = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!permissions.can_edit) return;
    const file = e.target.files?.[0];
    if (!file) return;

    setImporting(true);
    try {
      await importFile(file);
    } catch (err) {
      logError('[Attendance] Excel import failed', err);
      toast({
        title: t('importFailed'),
        description: getErrorMessage(err, t('fileReadFailed')),
        variant: 'destructive',
      });
    } finally {
      setImporting(false);
      e.target.value = '';
    }
  };

  const handlePrintTable = () => {
    const table = monthlyTableRef.current?.querySelector('table');
    if (!table) {
      toast({ title: t('noTableToPrint') });
      return;
    }
    printHtmlTable(table, { title: t('monthlyAttendanceRecord') });
  };

  return (
    <div className="ds-page-stack" dir={isRTL ? 'rtl' : 'ltr'}>
      <PageHeader
        breadcrumbs={[t('home'), t('attendance')]}
        breadcrumbLabel={t('currentPagePath')}
        title={t('attendance')}
        description={t('attendancePageDescription')}
        actions={(
          <>
          <div className="inline-flex items-center rounded-xl bg-muted/40 p-1 px-3 border border-border/50 text-xs font-bold text-muted-foreground ms-1">
            <CalendarDays size={13} className="me-1.5 text-primary/70" />
            <span>{t('periodLabel', { month: monthLabel, year: selectedYear })}</span>
          </div>

          <FileActionsMenu
            onExport={handleExportAttendance}
            onDownloadTemplate={handleAttendanceTemplate}
            onImportFile={async (file) => {
              const fakeEvent = { target: { files: [file], value: '' } } as unknown as React.ChangeEvent<HTMLInputElement>;
              await handleImportAttendance(fakeEvent);
            }}
            onPrint={handlePrintTable}
            hideImport={!permissions.can_edit}
            labels={{
              export: t('exportMonthlySummary'),
              template: t('downloadTemplate'),
              import: t('importExcel'),
              print: t('printTable'),
            }}
            loading={importing}
          />
          </>
        )}
      />

      <div className="space-y-2">
        <div ref={monthlyTableRef}>
          <MonthlyRecord
            selectedMonth={Number(selectedMonth)}
            selectedYear={Number(selectedYear)}
            canEdit={permissions.can_edit}
            toolbarActions={(
              <PendingAttendanceRequestsBanner
                canEdit={permissions.can_edit}
                onAttendanceChanged={() => {
                  queryClient.invalidateQueries({ queryKey: ['attendance'] });
                  // A request can be for any date, so every month's payroll is stale.
                  payrollChangedForAllMonths(queryClient, uid).catch(() => {});
                }}
              />
            )}
          />
        </div>
      </div>
    </div>
  );
};

export default Attendance;
