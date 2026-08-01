import type React from 'react';
import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@shared/components/ui/button';
import { CalendarDays, Download, FileSpreadsheet, FolderOpen, Loader2, Printer, Upload } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@shared/components/ui/dropdown-menu';
import MonthlyRecord from '@modules/attendance/components/MonthlyRecord';
import { useLanguage } from '@app/providers/LanguageContext';
import { useTranslation } from 'react-i18next';
import { loadXlsx } from '@shared/lib/xlsx';
import { printHtmlTable } from '@shared/lib/printTable';
import attendanceService from '@services/attendanceService';
import { useToast } from '@shared/hooks/use-toast';
import { useAuthQueryGate, authQueryUserId } from '@shared/hooks/useAuthQueryGate';
import { useTemporalContext } from '@app/providers/TemporalContext';
import { buildAttendanceMatrixSheetData, parseAttendanceImportMatrix } from '@modules/attendance/lib/attendanceDomain';

const Attendance = () => {
  const { userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  const queryClient = useQueryClient();
  const { isRTL, lang } = useLanguage();
  const { t } = useTranslation();
  const { selectedMonth: globalMonth } = useTemporalContext();
  const importRef = useRef<HTMLInputElement>(null);
  const monthlyTableRef = useRef<HTMLDivElement>(null);
  const { toast } = useToast();
  const [importing, setImporting] = useState(false);

  // Selected date is derived from Global Temporal Context (YYYY-MM)
  const [yearStr, monthStr] = globalMonth.split('-');
  const selectedYear = yearStr;
  const selectedMonth = String(Number(monthStr) - 1); // 0-indexed for components
  const monthNumberStr = String(Number(monthStr)).padStart(2, '0');
  const monthLabel = new Intl.DateTimeFormat(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-US', {
    month: 'long',
  }).format(new Date(Number(selectedYear), Number(selectedMonth), 1));

  const getMonthlyAttendanceData = async () => {
    const year = Number(selectedYear);
    const month = Number(selectedMonth);
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const startDate = `${year}-${monthNumberStr}-01`;
    const endDate = `${year}-${monthNumberStr}-${String(daysInMonth).padStart(2, '0')}`;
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
      const XLSX = await loadXlsx();
      const ws = XLSX.utils.aoa_to_sheet(sheetData);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, t('attendance'));
      XLSX.writeFile(wb, `attendance_${selectedYear}-${monthNumberStr}.xlsx`);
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
      const XLSX = await loadXlsx();
      const ws = XLSX.utils.aoa_to_sheet(sheetData);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, t('template'));
      XLSX.writeFile(wb, `template_attendance_${selectedYear}-${monthNumberStr}.xlsx`);
      toast({ title: t('downloadSuccess') || 'تم تحميل القالب بنجاح' });
    } catch {
      toast({ title: t('exportFailed'), variant: 'destructive' });
    }
  };

  // eslint-disable-next-line sonarjs/cognitive-complexity
  const handleImportAttendance = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setImporting(true);
    try {
      const data = await file.arrayBuffer();
      const XLSX = await loadXlsx();
      const workbook = XLSX.read(data, { type: 'array' });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const json = XLSX.utils.sheet_to_json<Array<string | number | undefined | null>>(sheet, { header: 1 });

      if (json.length === 0) {
        toast({ title: t('emptyFile'), description: t('noDataAfterHeader'), variant: 'destructive' });
        return;
      }

      const daysInMonth = new Date(Number(selectedYear), Number(selectedMonth) + 1, 0).getDate();
      const parsedRecords = parseAttendanceImportMatrix(json, selectedYear, monthNumberStr, daysInMonth);

      if (parsedRecords.length === 0) {
        toast({ title: t('emptyFile'), description: t('noDataAfterHeader'), variant: 'destructive' });
        return;
      }

      // Fetch employee list to resolve names → UUIDs
      const employeesData = await attendanceService.getDailyAttendanceBase();
      const employees = employeesData.employees as Array<{ id: string; name: string }>;
      const nameToId = new Map<string, string>();
      for (const emp of employees) {
        nameToId.set(emp.name.trim(), emp.id);
        nameToId.set(emp.name.trim().replaceAll(/\s+/g, ' '), emp.id);
      }

      const validPayloads: Array<{
        employee_id: string;
        date: string;
        status: 'present' | 'absent' | 'leave' | 'sick' | 'late';
        check_in: null;
        check_out: null;
        note: string;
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
            check_in: null,
            check_out: null,
            note: '',
          });
        }
      }

      // Chunk upserts in batches of 500
      const BATCH_SIZE = 500;
      for (let i = 0; i < validPayloads.length; i += BATCH_SIZE) {
        const batch = validPayloads.slice(i, i + BATCH_SIZE);
        await attendanceService.bulkUpsertDailyAttendance(batch);
      }

      for (const del of deletePayloads) {
        await attendanceService.deleteDailyAttendanceByKeys(del.employee_id, del.date);
      }

      const imported = validPayloads.length;
      const failed = unmatchedNames.size;
      const uniqueUnmatched = [...unmatchedNames];

      await queryClient.invalidateQueries({ queryKey: ['attendance', 'monthly', uid, selectedYear, selectedMonth] });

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

      toast({
        title: t('importCompleted'),
        description,
        variant: failed > 0 ? 'destructive' : 'default',
      });
    } catch {
      toast({ title: t('importFailed'), description: t('fileReadFailed'), variant: 'destructive' });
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
    <div className="space-y-3" dir={isRTL ? 'rtl' : 'ltr'}>
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <nav className="page-breadcrumb">
            <span>{t('home')}</span>
            <span className="page-breadcrumb-sep">/</span>
            <span>{t('attendance')}</span>
          </nav>
          <h1 className="page-title">{t('attendance')}</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-xl bg-muted/40 p-1 px-3 border border-border/50 text-[11px] font-bold text-muted-foreground ms-1">
            <CalendarDays size={13} className="me-1.5 text-primary/70" />
            <span>{t('periodLabel', { month: monthLabel, year: selectedYear })}</span>
          </div>

          <input ref={importRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={handleImportAttendance} disabled={importing} />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="gap-1.5 h-8">
                <FolderOpen size={14} />
                {t('files')}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={handleExportAttendance}>
                <Download size={14} /> {t('exportMonthlySummary')}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleAttendanceTemplate}>
                <FileSpreadsheet size={14} /> {t('downloadTemplate')}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => importRef.current?.click()} disabled={importing}>
                {importing ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} {t('importExcel')}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={handlePrintTable}><Printer size={14} /> {t('printTable')}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="space-y-2">
        <div ref={monthlyTableRef}>
          <MonthlyRecord selectedMonth={Number(selectedMonth)} selectedYear={Number(selectedYear)} />
        </div>
      </div>
    </div>
  );
};

export default Attendance;
