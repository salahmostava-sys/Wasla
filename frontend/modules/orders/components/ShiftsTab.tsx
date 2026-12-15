import { createPortal } from 'react-dom';
import { useEffect, useState, useMemo, useCallback, useRef, type KeyboardEvent } from 'react';
import { Loader2, Save, Clock, X } from 'lucide-react';
import { toast } from '@shared/components/ui/sonner';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { downloadAoaWorkbook, readExcelMatrix } from '@shared/lib/xlsx';
import { printInIframe, buildPrintCss } from '@shared/lib/printing';
import { FileActionsMenu } from '@shared/components/table/FileActionsMenu';
import { isHoursTrackedApp, isShiftCapableApp } from '@shared/lib/workType';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@shared/components/ui/alert-dialog';
import { HoursCellMenu } from '@modules/orders/components/HoursCellMenu';
import { HoursStatusCounters, HoursSummaryCell } from '@modules/orders/components/HoursSummary';
import { hoursStatus, monthHours, type HoursStatusKind } from '@modules/orders/lib/hoursGrid';
import { formatHours } from '@modules/orders/lib/hoursFormat';
import type { App, Employee } from '@modules/orders/types';
import { getErrorMessage } from '@services/serviceError';
import { isStringValue, usePersistentState } from '@shared/hooks/usePersistentState';
import { SkeletonPage } from '@shared/components/ui/skeleton';
import { tl, useTl } from '@app/i18n/literals';
import { getDaysInMonth, todayDayInMonth } from '@modules/orders/lib/dateMonth';
import { getShiftDayHeaderClass, ShiftRow, ShiftGrid, processImportRows, getSelectValue, getShiftCellDisplay, getShiftCellClassName, buildGridFromShifts, gridToShiftRows } from '@modules/orders/lib/shiftsGrid';

const DIGIT_KEY = /^[0-9\u0660-\u0669\u06F0-\u06F9]$/;

/** An hours cell as text: the hours themselves, or the leave / absence word. */
function getHoursExportValue(value: number, hasExplicitValue: boolean): string | number {
  if (value > 0) return value;
  return getAttendanceExportLabel(value, hasExplicitValue);
}

function getHoursCellDisplay(value: number, isAbsent: boolean) {
  if (value > 0) return { label: formatHours(value), colorClass: 'text-success tabular-nums' };
  return getShiftCellDisplay(value, isAbsent);
}

/** Human label for a grid value */
const ATTENDANCE_LABELS: Record<number, string> = {
  get 1() { return tl('حاضر'); },
  get 0() { return tl('غائب'); },
  get [-1]() { return tl('إجازة براتب'); },
  get [-2]() { return tl('إجازة مرضى'); },
};

type Props = {
  year: number;
  month: number;
  shifts: ShiftRow[];
  employees: Employee[];
  allEmployees?: Employee[];
  apps: App[];
  /** The shift app this grid edits and saves; one app at a time. */
  selectedAppId: string;
  onSelectApp: (appId: string) => void;
  loading: boolean;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onSave: (shifts: ShiftRow[]) => Promise<void>;
  canEdit: boolean;
  actionsContainer?: HTMLElement | null;
};

function buildNameMap(employees: Employee[]): Map<string, string> {
  const nameMap = new Map<string, string>();
  employees.forEach((emp) => {
    nameMap.set(emp.name.trim(), emp.id);
    nameMap.set(emp.name.trim().replaceAll(/\s+/g, ' '), emp.id);
  });
  return nameMap;
}
function getAttendanceExportLabel(value: number, hasExplicitValue: boolean): string {
  if (value > 0) return tl('حاضر');
  if (value === -1) return tl('إجازة براتب');
  if (value === -2) return tl('إجازة مرضى');
  if (hasExplicitValue) return tl('غائب');
  return '';
}

export function ShiftsTab({
  year,
  month,
  shifts,
  employees,
  allEmployees,
  apps,
  selectedAppId,
  onSelectApp,
  loading,
  onPrevMonth: _onPrevMonth,
  onNextMonth: _onNextMonth,
  onSave,
  canEdit,
  actionsContainer,
}: Readonly<Props>) {
  const tl = useTl();
  const shiftApps = useMemo(() => apps.filter(isShiftCapableApp), [apps]);
  const selectedApp = shiftApps.find((app) => app.id === selectedAppId) ?? shiftApps[0];
  const shiftAppId = selectedApp?.id ?? '';
  const hoursMode = selectedApp ? isHoursTrackedApp(selectedApp) : false;
  const hoursTarget = selectedApp?.monthly_hours_target ?? 0;
  const defaultHours = selectedApp?.default_shift_hours ?? null;

  const allShiftEmployees = useMemo(() => {
    const empIds = new Set(employees.map((e) => e.id));
    const extras: typeof employees = [];
    shifts.forEach((s) => {
      if (!empIds.has(s.employee_id)) {
        empIds.add(s.employee_id);
        extras.push({
          id: s.employee_id,
          name: s.employee?.name ?? s.employee_id,
          salary_type: 'shift',
          status: 'active',
          sponsorship_status: null,
        });
      }
    });
    return [...employees, ...extras];
  }, [employees, shifts]);

  const [grid, setGrid] = useState<ShiftGrid>(() => buildGridFromShifts(shifts));
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = usePersistentState('grid:shifts:search:v1', '', isStringValue);
  const [editingCell, setEditingCell] = useState<string | null>(null);
  /** Digits typed on a focused hours cell before its menu opened. */
  const [editingInput, setEditingInput] = useState<string | undefined>(undefined);
  /** Edits not yet saved; switching apps would drop them, so it asks first. */
  const [dirty, setDirty] = useState(false);
  const [pendingAppId, setPendingAppId] = useState<string | null>(null);

  useEffect(() => {
    setGrid(buildGridFromShifts(shifts));
    setDirty(false);
    setEditingCell(null);
  }, [shifts]);

  const days = getDaysInMonth(year, month);
  const dayArr = useMemo(() => Array.from({ length: days }, (_, i) => i + 1), [days]);

  const filteredEmployees = useMemo(
    () => (search ? allShiftEmployees.filter((e) => e.name.includes(search)) : allShiftEmployees),
    [allShiftEmployees, search],
  );

  const getVal = useCallback(
    (empId: string, day: number) => grid[`${empId}::${day}`] ?? 0,
    [grid],
  );

  /** Count of days where employee was PRESENT (hours > 0) */
  const empPresentTotal = useCallback(
    (empId: string) => dayArr.reduce((s, d) => s + (getVal(empId, d) > 0 ? 1 : 0), 0),
    [dayArr, getVal],
  );

  /** Count of days where employee was on LEAVE (hours < 0) */
  const empLeaveTotal = useCallback(
    (empId: string) => dayArr.reduce((s, d) => s + (getVal(empId, d) < 0 ? 1 : 0), 0),
    [dayArr, getVal],
  );

  const empHoursTotal = useCallback((empId: string) => monthHours(grid, empId, days), [grid, days]);

  const handleCellClick = (empId: string, day: number) => {
    if (!canEdit) return;
    const key = `${empId}::${day}`;
    setEditingInput(undefined);
    if (editingCell === key) {
      setEditingCell(null);
      return;
    }
    setEditingCell(key);
  };

  /** Hours cells take typing directly: a digit opens the menu with it, Delete clears. */
  const handleHoursCellKeyDown = (event: KeyboardEvent<HTMLButtonElement>, key: string) => {
    if (!canEdit || !hoursMode) return;
    if (DIGIT_KEY.test(event.key)) {
      event.preventDefault();
      setEditingInput(event.key);
      setEditingCell(key);
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      commitAttendance(key, null);
    }
  };

  const requestAppChange = (appId: string) => {
    if (appId === shiftAppId) return;
    if (dirty) {
      setPendingAppId(appId);
      return;
    }
    onSelectApp(appId);
  };

  /** Set an explicit attendance value; pass null to clear the cell entirely */
  const commitAttendance = (key: string, value: number | null) => {
    setGrid((prev) => {
      const next = { ...prev };
      if (value === null) {
        Reflect.deleteProperty(next, key); // "فاضي" — remove from grid
      } else {
        next[key] = value; // 0=غائب, >0=حاضر/ساعات, -1=إجازة براتب, -2=إجازة مرضى
      }
      return next;
    });
    setDirty(true);
    setEditingCell(null);
    setEditingInput(undefined);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const rows = gridToShiftRows(grid, year, month, shiftAppId);
      await onSave(rows);
      setDirty(false);
    } finally {
      setSaving(false);
    }
  };

  const tableRef = useRef<HTMLTableElement>(null);

  const exportExcel = async () => {
    const headers = ['الموظف', ...dayArr.map(String), hoursMode ? 'الساعات' : 'الحاضر', 'الإجازة'];
    const rows = filteredEmployees.map((emp) => {
      const values: Array<string | number> = [emp.name];
      dayArr.forEach((d) => {
        const v = getVal(emp.id, d);
        const key = `${emp.id}::${d}`;
        values.push(hoursMode ? getHoursExportValue(v, grid[key] !== undefined) : getAttendanceExportLabel(v, grid[key] !== undefined));
      });
      values.push(hoursMode ? empHoursTotal(emp.id) : empPresentTotal(emp.id), empLeaveTotal(emp.id));
      return values;
    });
    await downloadAoaWorkbook([headers, ...rows], { sheetName: 'الدوام', fileName: `دوام_${month}_${year}.xlsx` });
  };

  const handleImportFile = async (file: File) => {
    try {
      const matrix = await readExcelMatrix(await file.arrayBuffer());

      if (matrix.length < 2) {
        toast.error(tl('الملف فارغ'), { description: tl('يجب أن يحتوي على صف عناوين + بيانات') });
        return;
      }

      const importEmployeeList = allEmployees && allEmployees.length > 0 ? allEmployees : allShiftEmployees;
      const nameMap = buildNameMap(importEmployeeList);
      const { imported, skipped, errors, warnings } = processImportRows(
        matrix, dayArr, nameMap, setGrid, hoursMode ? 'hours' : 'attendance', defaultHours,
      );
      const totalRows = matrix.length - 1;
      if (imported > 0) setDirty(true);
      const problems = [...errors, ...warnings];

      if (problems.length > 0) {
        toast.warning(tl('تم الاستيراد مع تحذيرات'), {
          description: tl('نجح: {{imported}} خلية | تخطي: {{skipped}} صف\n{{value}}', { imported, skipped, value: problems.slice(0, 5).join('\n') }),
          duration: 10000,
        });
      } else {
        toast.success(tl('تم الاستيراد'), { description: tl('{{imported}} خلية من {{totalRows}} صف', { imported, totalRows }) });
      }
    } catch (err) {
      toast.error(tl('فشل الاستيراد'), { description: getErrorMessage(err, tl('خطأ في قراءة الملف')) });
    }
  };

  const downloadTemplate = async () => {
    const headers = ['الموظف', ...dayArr.map(String)];
    const rows = filteredEmployees.map((emp) => [
      emp.name,
      ...dayArr.map((day) => {
        const key = `${emp.id}::${day}`;
        return hoursMode
          ? getHoursExportValue(getVal(emp.id, day), grid[key] !== undefined)
          : getAttendanceExportLabel(getVal(emp.id, day), grid[key] !== undefined);
      }),
    ]);
    await downloadAoaWorkbook([headers, ...rows], { sheetName: 'قالب الدوام', fileName: `قالب_دوام_${month}_${year}.xlsx` });
    toast.success(tl('تم تنزيل القالب'), {
      description: hoursMode
        ? tl('القيم المقبولة: عدد الساعات (مثلاً 9.5) / حاضر / غائب / إجازة براتب / إجازة مرضى')
        : tl('القيم المقبولة: حاضر / غائب / إجازة براتب / إجازة مرضى'),
    });
  };

  const handlePrint = () => {
    const table = tableRef.current;
    if (!table) return;
    printInIframe({
      title: tl('دوام {{month}}/{{year}}', { month, year }),
      css: buildPrintCss({ dense: true, extra: 'th,td{text-align:center;border:1px solid #cbd5e1}' }),
      render: (doc) => {
        const h2 = doc.createElement('h2');
        h2.textContent = `دوام شهر ${month}/${year} — ${filteredEmployees.length} موظف`;
        doc.body.appendChild(h2);
        doc.body.appendChild(table.cloneNode(true));
      },
    });
  };

  const today = todayDayInMonth(year, month);

  const grandTotal = useMemo(
    () => filteredEmployees.reduce((s, e) => s + (hoursMode ? empHoursTotal(e.id) : empPresentTotal(e.id)), 0),
    [filteredEmployees, empPresentTotal, empHoursTotal, hoursMode],
  );

  const statusCounts = useMemo(() => {
    const counts: Record<HoursStatusKind, number> = { ok: 0, near: 0, far: 0 };
    if (!hoursMode) return counts;
    filteredEmployees.forEach((e) => { counts[hoursStatus(empHoursTotal(e.id), hoursTarget).kind] += 1; });
    return counts;
  }, [filteredEmployees, empHoursTotal, hoursMode, hoursTarget]);

  const summaryWidth = hoursMode ? 178 : 80;

  if (shiftApps.length === 0) {
    return (
      <div className="text-center py-16 text-muted-foreground">
        <Clock size={36} className="mx-auto mb-3 text-muted-foreground/30" />
        <p className="font-medium">{tl('لا توجد منصات دوام')}</p>
        <p className="text-xs mt-1">{tl('أضف منصة بنوع "دوام" أو "مختلط" من إعدادات التطبيقات')}</p>
      </div>
    );
  }

  const shiftActions = (
    <div className="flex items-center gap-2">
      <FileActionsMenu
        onExport={exportExcel}
        onDownloadTemplate={downloadTemplate}
        onImportFile={handleImportFile}
        onPrint={handlePrint}
        hideImport={!canEdit}
      />
      {canEdit && (
        <Button size="sm" onClick={handleSave} disabled={saving} className="h-9 gap-1.5 px-3.5 text-xs font-medium rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 shadow-2xs transition-colors">
          {saving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
          {tl('حفظ')}
        </Button>
      )}
    </div>
  );

  const placedShiftActions = actionsContainer ? createPortal(shiftActions, actionsContainer) : null;

  return (
    <div className="space-y-3">
      {placedShiftActions}
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2.5 justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <Select value={shiftAppId} onValueChange={(v) => requestAppChange(String(v))}>
            <SelectTrigger aria-label={tl('المنصة')} className="h-9 w-auto min-w-36 gap-1.5 rounded-lg border-border/80 bg-card px-3 text-xs shadow-2xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {shiftApps.map((app) => (
                <SelectItem key={app.id} value={app.id}>{app.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="flex items-center gap-2">
            <Input
              placeholder={tl('بحث عن موظف…')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-9 w-48 sm:w-56 text-xs rounded-lg border-border/80 bg-card shadow-2xs"
            />
            <span className="h-9 inline-flex items-center px-2.5 rounded-lg border border-border/80 bg-card text-xs text-muted-foreground shadow-2xs shrink-0 tabular-nums">
              {tl('{{value}} من {{value2}} موظف', { value: filteredEmployees.length.toLocaleString('en-US'), value2: allShiftEmployees.length.toLocaleString('en-US') })}
            </span>
            {search && (
              <Button type="button" variant="ghost" size="sm" className="h-9 w-9 p-0" onClick={() => setSearch('')} aria-label={tl('مسح البحث')}>
                <X size={14} />
              </Button>
            )}
          </div>
          {hoursMode && <HoursStatusCounters target={hoursTarget} counts={statusCounts} />}
        </div>

        {!actionsContainer && shiftActions}
      </div>

      {/* Grid */}
      <div className="bg-card shadow-card overflow-x-auto w-full rounded-2xl">
        {loading ? (
          <SkeletonPage label={tl('جاري التحميل…')} variant="section" />
        ) : (
          <table ref={tableRef} className="dense-grid-table w-full leading-tight" style={{ minWidth: `${36 + 132 + days * 44 + summaryWidth}px` }}>
            <thead className="sticky top-0 z-20">
              <tr className="bg-muted border-b-2 border-border">
                <th className="ta-th sticky start-0 z-40 bg-muted px-0.5 border-e border-border" style={{ minWidth: 36, width: 36 }}>
                  #
                </th>
                <th className="ta-th sticky z-30 bg-muted text-start px-1.5 text-foreground border-e-2 border-border shadow-[4px_0_12px_-2px_rgba(15,23,42,0.08)] dark:shadow-[4px_0_12px_-2px_rgba(2,6,23,0.45)]" style={{ insetInlineStart: 36, minWidth: 132 }}>
                  {tl('الموظف')}
                </th>
                {dayArr.map((d) => {
                  const dow = new Date(year, month - 1, d).getDay();
                  const isWeekend = dow === 5 || dow === 6;
                  const isToday = d === today;
                  return (
                    <th
                      key={d}
                      className={`text-center px-0.5 py-1.5 font-medium border-e border-border/50
                        ${getShiftDayHeaderClass(isToday, isWeekend)}`}
                      style={{ minWidth: 44 }}
                    >
                      {d}
                    </th>
                  );
                })}
                <th className="ta-th sticky end-0 z-30 font-bold text-primary bg-muted border-s-2 border-border" style={{ minWidth: summaryWidth }}>
                  {hoursMode ? tl('الساعات / التارجت') : tl('الملخص')}
                </th>
              </tr>
            </thead>

            <tbody>
              {filteredEmployees.length === 0 ? (
                <tr>
                  <td colSpan={days + 3} className="ta-td text-muted-foreground">
                    <div className="flex flex-col items-center gap-2 py-6">
                      <span>{search ? tl('لا توجد نتائج مطابقة') : tl('لا يوجد موظفين دوام')}</span>
                      {search && (
                        <Button type="button" variant="outline" size="sm" onClick={() => setSearch('')}>
                          {tl('مسح البحث')}
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                filteredEmployees.map((emp, idx) => {
                  const presentTotal = empPresentTotal(emp.id);
                  const leaveTotal = empLeaveTotal(emp.id);
                  const rowBg = idx % 2 === 0 ? 'hsl(var(--card))' : 'hsl(var(--muted))';

                  return (
                    <tr key={emp.id} className="border-b border-border/40">
                      <td
                        className="ta-td sticky start-0 z-20 px-0.5 border-e border-border tabular-nums text-muted-foreground font-medium"
                        style={{ backgroundColor: rowBg, minWidth: 36, width: 36 }}
                      >
                        {idx + 1}
                      </td>
                      <td
                        className="ta-td sticky z-10 px-1.5 border-e-2 border-border shadow-[4px_0_12px_-2px_rgba(15,23,42,0.08)] dark:shadow-[4px_0_12px_-2px_rgba(2,6,23,0.45)]"
                        style={{ backgroundColor: rowBg, insetInlineStart: 36, minWidth: 132 }}
                      >
                        <span className="font-medium text-foreground truncate max-w-[7.5rem] block" title={emp.name}>
                          {emp.name}
                        </span>
                      </td>

                      {dayArr.map((d) => {
                        const val = getVal(emp.id, d);
                        const cellKey = `${emp.id}::${d}`;
                        const isEditing = editingCell === cellKey;
                        const dow = new Date(year, month - 1, d).getDay();
                        const isWeekend = dow === 5 || dow === 6;
                        const isToday = d === today;
                        const isAbsent = val === 0 && grid[cellKey] !== undefined;
                        const display = hoursMode ? getHoursCellDisplay(val, isAbsent) : getShiftCellDisplay(val, isAbsent);
                        const cellButton = (
                          <Button variant="ghost"
                            type="button"
                            disabled={!canEdit}
                            aria-label={tl('{{name}} — يوم {{day}}: {{value}}', { name: emp.name, day: d, value: display ? display.label : tl('لم يُحدد') })}
                            onClick={() => handleCellClick(emp.id, d)}
                            onKeyDown={(event) => handleHoursCellKeyDown(event, cellKey)}
                            className="w-full h-7 text-xs p-0 text-center font-semibold rounded hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                          >
                            {display ? (
                              <span className={display.colorClass}>{display.label}</span>
                            ) : (
                              <span className="text-muted-foreground/60">·</span>
                            )}
                          </Button>
                        );

                        return (
                          <td
                            key={d}
                            className={getShiftCellClassName(isToday, isWeekend, isEditing, canEdit)}
                            style={{ minWidth: 44 }}
                          >
                            {isEditing && hoursMode ? (
                              <HoursCellMenu
                                open
                                trigger={cellButton}
                                employeeName={emp.name}
                                day={d}
                                value={grid[cellKey]}
                                defaultHours={defaultHours}
                                initialInput={editingInput}
                                onCommit={(value) => commitAttendance(cellKey, value)}
                                onClose={() => { setEditingCell(null); setEditingInput(undefined); }}
                              />
                            ) : isEditing ? (
                              <AttendanceCellSelect
                                val={val}
                                isAbsent={isAbsent}
                                placeholder={display ? display.label : '—'}
                                onCommit={(value) => commitAttendance(cellKey, value)}
                              />
                            ) : (
                              cellButton
                            )}
                          </td>
                        );
                      })}

                      {/* Summary column */}
                      <td
                        className="ta-td sticky end-0 z-10 border-s-2 border-border bg-muted"
                        style={{ minWidth: summaryWidth }}
                      >
                        {hoursMode ? (
                          <HoursSummaryCell hours={empHoursTotal(emp.id)} target={hoursTarget} />
                        ) : (
                        <div className="flex flex-col items-center leading-tight">
                          <div className="flex items-center gap-0.5 tabular-nums">
                            <span className="text-success font-bold text-xs">{presentTotal}</span>
                            {leaveTotal > 0 && (
                              <>
                                <span className="text-muted-foreground/40 text-xs">+</span>
                                <span className="text-info font-bold text-xs">{tl('{{leaveTotal}}ج', { leaveTotal })}</span>
                              </>
                            )}
                            <span className="text-muted-foreground/60 text-xs">/{days}</span>
                          </div>
                        </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}

              {/* Totals row */}
              {filteredEmployees.length > 0 && (
                <tr className="border-t-2 border-border font-semibold">
                  <td className="ta-td sticky start-0 z-20 px-0.5 border-e border-border text-muted-foreground bg-muted" style={{ minWidth: 36, width: 36 }}>
                    —
                  </td>
                  <td className="ta-td sticky z-10 px-1.5 font-bold border-e-2 border-border text-foreground bg-muted shadow-[4px_0_12px_-2px_rgba(15,23,42,0.08)] dark:shadow-[4px_0_12px_-2px_rgba(2,6,23,0.45)]" style={{ insetInlineStart: 36, minWidth: 132 }}>
                    {tl('الإجمالي')}
                  </td>
                  {dayArr.map((d) => {
                    const presentCount = filteredEmployees.reduce((s, e) => {
                      const v = getVal(e.id, d);
                      if (v <= 0) return s;
                      return s + (hoursMode ? v : 1);
                    }, 0);
                    const leaveCount  = filteredEmployees.reduce((s, e) => s + (getVal(e.id, d) < 0 ? 1 : 0), 0);
                    const isToday = d === today;
                    return (
                      <td
                        key={d}
                        className={`text-center px-0.5 py-1.5 border-e border-border/40 ${isToday ? 'bg-primary/10' : ''}`}
                        style={{ minWidth: 44, backgroundColor: isToday ? undefined : 'hsl(var(--muted) / 0.4)' }}
                      >
                        <div className="flex flex-col items-center leading-tight">
                          {presentCount > 0 ? (
                            <span className="font-bold text-success text-xs tabular-nums">{hoursMode ? formatHours(presentCount) : presentCount}</span>
                          ) : (
                            <span className="text-muted-foreground/60 text-xs">0</span>
                          )}
                          {leaveCount > 0 && (
                            <span className="text-info text-xs">{tl('{{leaveCount}}ج', { leaveCount })}</span>
                          )}
                        </div>
                      </td>
                    );
                  })}
                  <td className="ta-td sticky end-0 z-10 px-1.5 font-bold text-primary border-s-2 border-border bg-muted tabular-nums" style={{ minWidth: summaryWidth }}>
                    {hoursMode ? tl('{{hours}} س', { hours: formatHours(grandTotal) }) : grandTotal}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>

      <ShiftsLegend hoursMode={hoursMode} />

      <AlertDialog open={pendingAppId !== null} onOpenChange={(open) => { if (!open) setPendingAppId(null); }}>
        <AlertDialogContent dir="rtl" className="max-w-sm">
          <AlertDialogHeader>
            <AlertDialogTitle>{tl('تعديلات غير محفوظة')}</AlertDialogTitle>
            <AlertDialogDescription>
              {tl('عندك تعديلات على دوام {{app}} لم تُحفظ. لو غيّرت المنصة ستضيع.', { app: selectedApp?.name ?? '' })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2">
            <AlertDialogCancel>{tl('إلغاء')}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                const next = pendingAppId;
                setPendingAppId(null);
                if (next) onSelectApp(next);
              }}
            >
              {tl('تجاهل التعديلات')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export { ATTENDANCE_LABELS };

function AttendanceCellSelect({ val, isAbsent, placeholder, onCommit }: Readonly<{
  val: number;
  isAbsent: boolean;
  placeholder: string;
  onCommit: (value: number | null) => void;
}>) {
  const tl = useTl();
  return (
    <Select
      open
      value={getSelectValue(val, isAbsent) || '__empty_shift__'}
      onValueChange={(v) => onCommit(v === '__empty_shift__' ? null : Number(v))}
    >
      <SelectTrigger className="h-7 w-full p-1 text-xs">
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent dir="rtl">
        <SelectItem value="1">{tl('حاضر (1)')}</SelectItem>
        <SelectItem value="0">{tl('غائب (0)')}</SelectItem>
        <SelectItem value="-1">{tl('إجازة براتب')}</SelectItem>
        <SelectItem value="-2">{tl('إجازة مرضى')}</SelectItem>
        <SelectItem value="__empty_shift__">{tl('فارغ (مسح)')}</SelectItem>
      </SelectContent>
    </Select>
  );
}

function ShiftsLegend({ hoursMode }: Readonly<{ hoursMode: boolean }>) {
  const tl = useTl();
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground px-1">
      <span className="flex items-center gap-1">
        <span className="w-2.5 h-2.5 rounded-full bg-success inline-block" />{' '}{hoursMode ? tl('ساعات الدوام') : tl('حاضر')}
      </span>
      <span className="flex items-center gap-1">
        <span className="w-2.5 h-2.5 rounded-full bg-destructive inline-block" />{' '}{tl('غائب')}
      </span>
      <span className="flex items-center gap-1">
        <span className="w-2.5 h-2.5 rounded-full bg-info inline-block" />{' '}{tl('إجازة براتب')}
      </span>
      <span className="flex items-center gap-1">
        <span className="w-2.5 h-2.5 rounded-full bg-warning inline-block" />{' '}{tl('إجازة مرضى')}
      </span>
      <span className="flex items-center gap-1">
        <span className="w-2.5 h-2.5 rounded-full bg-muted-foreground/20 inline-block" />{' '}{tl('لم يُحدد')}
      </span>
      {hoursMode ? (
        <>
          <span className="text-muted-foreground">{tl('• اضغط على الخلية: تفتح القائمة — اكتب الساعات أو اختار رقم سريع أو حالة')}</span>
          <span className="text-muted-foreground">{tl('• أو قف على الخلية واكتب الرقم ← Enter · Delete للمسح')}</span>
          <span className="text-muted-foreground">{tl('• الملخص = مجموع ساعات الشهر من التارجت')}</span>
        </>
      ) : (
        <>
          <span className="text-muted-foreground">{tl('• ج = أيام إجازة (لا تُحسب في الحاضر)')}</span>
          <span className="text-muted-foreground">{tl('• اضغط على الخلية لتغيير الحالة')}</span>
        </>
      )}
    </div>
  );
}
