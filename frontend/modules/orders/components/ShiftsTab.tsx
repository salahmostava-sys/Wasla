import type React from 'react';
import { createPortal } from 'react-dom';
import { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import { Loader2, Save, Clock, X } from 'lucide-react';
import { toast } from '@shared/components/ui/sonner';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { downloadAoaWorkbook, readExcelMatrix } from '@shared/lib/xlsx';
import { printInIframe, buildPrintCss } from '@shared/lib/printing';
import { FileActionsMenu } from '@shared/components/table/FileActionsMenu';
import { isShiftCapableApp } from '@shared/lib/workType';
import type { App, Employee } from '@modules/orders/types';
import { getErrorMessage } from '@services/serviceError';
import { isStringValue, usePersistentState } from '@shared/hooks/usePersistentState';
import { SkeletonPage } from '@shared/components/ui/skeleton';
import { tl, useTl } from '@app/i18n/literals';

function getShiftDayHeaderClass(isToday: boolean, isWeekend: boolean): string {
  if (isToday) return 'bg-primary/20 text-primary font-bold';
  if (isWeekend) return 'text-muted-foreground/50 bg-muted/40';
  return 'text-muted-foreground';
}

export type ShiftRow = {
  id?: string;
  employee_id: string;
  app_id: string;
  date: string;
  hours_worked: number;
  notes?: string | null;
  employee?: { name: string };
  app?: { name: string };
};

/**
 * key = `${empId}::${day}`
 * value:
 *   1   = حاضر
 *   0   = غائب (explicit, stored locally — not persisted to DB)
 *  -1   = إجازة براتب
 *  -2   = إجازة مرضى
 * (key absent) = لم يُحدد
 */
type ShiftGrid = Record<string, number>;

/** Human label for a grid value */
const ATTENDANCE_LABELS: Record<number, string> = {
  get 1() { return tl('حاضر'); },
  get 0() { return tl('غائب'); },
  [-1]: 'إجازة براتب',
  [-2]: 'إجازة مرضى',
};

type Props = {
  year: number;
  month: number;
  shifts: ShiftRow[];
  employees: Employee[];
  allEmployees?: Employee[];
  apps: App[];
  loading: boolean;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onSave: (shifts: ShiftRow[]) => Promise<void>;
  canEdit: boolean;
  actionsContainer?: HTMLElement | null;
};

function getDaysInMonth(year: number, month: number) {
  return new Date(year, month, 0).getDate();
}

function buildNameMap(employees: Employee[]): Map<string, string> {
  const nameMap = new Map<string, string>();
  employees.forEach((emp) => {
    nameMap.set(emp.name.trim(), emp.id);
    nameMap.set(emp.name.trim().replaceAll(/\s+/g, ' '), emp.id);
  });
  return nameMap;
}

function parseCellToAttendance(cellValue: string): number | null {
  if (cellValue === 'حاضر' || cellValue === '1' || cellValue === 'present') return 1;
  if (cellValue === 'غائب' || cellValue === '0' || cellValue === 'absent') return 0;
  if (cellValue === 'إجازة براتب' || cellValue === 'paid_leave' || cellValue === '-1' || cellValue === 'إجازة') return -1;
  if (cellValue === 'إجازة مرضى' || cellValue === 'sick_leave' || cellValue === '-2' || cellValue === 'مرضى') return -2;
  return null;
}

function resolveEmployeeId(empName: string, nameMap: Map<string, string>): string | null {
  return nameMap.get(empName) ?? nameMap.get(empName.replaceAll(/\s+/g, ' ')) ?? null;
}

function processImportRows(
  matrix: unknown[][],
  dayArr: number[],
  nameMap: Map<string, string>,
  setGrid: React.Dispatch<React.SetStateAction<ShiftGrid>>,
): { imported: number; skipped: number; errors: string[] } {
  let imported = 0;
  let skipped = 0;
  const errors: string[] = [];
  for (let rowIdx = 1; rowIdx < matrix.length; rowIdx++) {
    const row = Array.isArray(matrix[rowIdx]) ? matrix[rowIdx] : [];
    const empName = String((row as string[])[0] ?? '').trim();
    if (!empName) { skipped++; continue; }
    const empId = resolveEmployeeId(empName, nameMap);
    if (!empId) {
      skipped++;
      errors.push(tl('صف {{value}}: "{{empName}}" غير موجود', { value: rowIdx + 1, empName }));
      continue;
    }
    for (let idx = 0; idx < dayArr.length; idx++) {
      const d = dayArr[idx];
      const cellValue = String((row as string[])[idx + 1] ?? '').trim();
      const key = `${empId}::${d}`;
      const attendance = parseCellToAttendance(cellValue);
      if (attendance !== null) {
        setGrid(prev => ({ ...prev, [key]: attendance }));
        imported++;
      }
    }
  }
  return { imported, skipped, errors };
}

function getSelectValue(val: number, isAbsent: boolean): string {
  if (val === -1) return '-1';
  if (val === -2) return '-2';
  if (val > 0) return '1';
  if (isAbsent) return '0';
  return '';
}

type CellDisplay = { label: string; colorClass: string } | null;

function getShiftCellDisplay(val: number, isAbsent: boolean): CellDisplay {
  if (val === -1) return { label: tl('إجازة'), colorClass: 'text-info' };
  if (val === -2) return { label: tl('مرضى'), colorClass: 'text-warning' };
  if (val > 0) return { label: tl('حاضر'), colorClass: 'text-success' };
  if (isAbsent) return { label: tl('غائب'), colorClass: 'text-destructive' };
  return null;
}

function getShiftCellClassName(isToday: boolean, isWeekend: boolean, isEditing: boolean, canEdit: boolean): string {
  const base = ['text-center', 'p-0', 'border-e', 'border-border/30', 'transition-colors'];
  
  let bg: string[] = [];
  if (isToday) {
    bg = ['bg-primary/10'];
  } else if (isWeekend) {
    bg = ['bg-muted/20'];
  }
  
  let interactive: string[] = [];
  if (isEditing) {
    interactive = ['ring-2', 'ring-inset', 'ring-primary'];
  } else if (canEdit) {
    interactive = ['cursor-pointer', 'hover:bg-primary/5'];
  }
  
  return [...base, ...bg, ...interactive].join(' ');
}function getAttendanceExportLabel(value: number, hasExplicitValue: boolean): string {
  if (value > 0) return tl('حاضر');
  if (value === -1) return tl('إجازة براتب');
  if (value === -2) return tl('إجازة مرضى');
  if (hasExplicitValue) return tl('غائب');
  return '';
}

function buildGridFromShifts(shifts: ShiftRow[]): ShiftGrid {
  const grid: ShiftGrid = {};
  for (const s of shifts) {
    if (!s.date || !s.employee_id) continue;
    const day = Number.parseInt(s.date.slice(8, 10), 10);
    if (Number.isNaN(day)) continue;
    const key = `${s.employee_id}::${day}`;
    // Include all non-zero values: present (>0) and leave statuses (<0)
    // hours_worked === 0 should never be saved to DB, but skip it for safety
    if (s.hours_worked !== 0) {
      grid[key] = s.hours_worked;
    }
  }
  return grid;
}

function gridToShiftRows(
  grid: ShiftGrid,
  year: number,
  month: number,
  shiftAppId: string,
): ShiftRow[] {
  const rows: ShiftRow[] = [];
  for (const [key, hours] of Object.entries(grid)) {
    // Skip absent (0) — only save present (1) and leave types (-1, -2)
    if (hours === 0) continue;
    const [empId, dayStr] = key.split('::');
    const day = Number.parseInt(dayStr, 10);
    if (!empId || Number.isNaN(day)) continue;
    rows.push({
      employee_id: empId,
      app_id: shiftAppId,
      date: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      hours_worked: hours,
    });
  }
  return rows;
}

export function ShiftsTab({
  year,
  month,
  shifts,
  employees,
  allEmployees,
  apps,
  loading,
  onPrevMonth: _onPrevMonth,
  onNextMonth: _onNextMonth,
  onSave,
  canEdit,
  actionsContainer,
}: Readonly<Props>) {
  const tl = useTl();
  const shiftApps = useMemo(() => apps.filter(isShiftCapableApp), [apps]);
  const shiftAppId = shiftApps[0]?.id ?? '';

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

  useEffect(() => {
    setGrid(buildGridFromShifts(shifts));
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

  // Keep backward compat — total = حاضر days only
  const _empMonthTotal = empPresentTotal;

  const handleCellClick = (empId: string, day: number) => {
    if (!canEdit) return;
    const key = `${empId}::${day}`;
    if (editingCell === key) {
      setEditingCell(null);
      return;
    }
    setEditingCell(key);
  };

  /** Set an explicit attendance value; pass null to clear the cell entirely */
  const commitAttendance = (key: string, value: number | null) => {
    setGrid((prev) => {
      const next = { ...prev };
      if (value === null) {
        delete next[key]; // "فاضي" — remove from grid
      } else {
        next[key] = value; // 0=غائب, 1=حاضر, -1=إجازة براتب, -2=إجازة مرضى
      }
      return next;
    });
    setEditingCell(null);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const rows = gridToShiftRows(grid, year, month, shiftAppId);
      await onSave(rows);
    } finally {
      setSaving(false);
    }
  };

  const tableRef = useRef<HTMLTableElement>(null);

  const exportExcel = async () => {
    const headers = ['الموظف', ...dayArr.map(String), 'الحاضر', 'الإجازة'];
    const rows = filteredEmployees.map((emp) => {
      const values: Array<string | number> = [emp.name];
      dayArr.forEach((d) => {
        const v = getVal(emp.id, d);
        const key = `${emp.id}::${d}`;
        values.push(getAttendanceExportLabel(v, grid[key] !== undefined));
      });
      values.push(empPresentTotal(emp.id), empLeaveTotal(emp.id));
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
      const { imported, skipped, errors } = processImportRows(matrix, dayArr, nameMap, setGrid);
      const totalRows = matrix.length - 1;

      if (errors.length > 0) {
        toast.warning(tl('تم الاستيراد مع تحذيرات'), {
          description: tl('نجح: {{imported}} خلية | تخطي: {{skipped}} صف\n{{value}}', { imported, skipped, value: errors.slice(0, 5).join('\n') }),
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
        return getAttendanceExportLabel(getVal(emp.id, day), grid[key] !== undefined);
      }),
    ]);
    await downloadAoaWorkbook([headers, ...rows], { sheetName: 'قالب الدوام', fileName: `قالب_دوام_${month}_${year}.xlsx` });
    toast.success(tl('تم تنزيل القالب'), {
      description: tl('القيم المقبولة: حاضر / غائب / إجازة براتب / إجازة مرضى'),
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

  const now = new Date();
  const today = now.getFullYear() === year && now.getMonth() + 1 === month ? now.getDate() : -1;

  const grandTotal = useMemo(
    () => filteredEmployees.reduce((s, e) => s + empPresentTotal(e.id), 0),
    [filteredEmployees, empPresentTotal],
  );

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
          <div className="flex items-center gap-2">
            <Input
              placeholder={tl('بحث عن موظف...')}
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
        </div>

        {!actionsContainer && shiftActions}
      </div>

      {/* Grid */}
      <div className="bg-card shadow-card overflow-x-auto w-full rounded-2xl">
        {loading ? (
          <SkeletonPage label={tl('جاري التحميل...')} variant="section" />
        ) : (
          <table ref={tableRef} className="dense-grid-table w-full leading-tight" style={{ minWidth: `${36 + 132 + days * 44 + 80}px` }}>
            <thead className="sticky top-0 z-20">
              <tr className="bg-muted border-b-2 border-border">
                <th className="ta-th sticky start-0 z-40 bg-muted px-0.5 border-e border-border" style={{ minWidth: 36, width: 36 }}>
                  #
                </th>
                <th className="ta-th sticky z-30 bg-muted text-start px-1.5 text-foreground border-e-2 border-border shadow-[4px_0_12px_-2px_rgba(0,0,0,0.06)] dark:shadow-[4px_0_12px_-2px_rgba(0,0,0,0.25)]" style={{ insetInlineStart: 36, minWidth: 132 }}>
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
                <th className="ta-th sticky end-0 z-30 font-bold text-primary bg-muted border-s-2 border-border" style={{ minWidth: 80 }}>
                  {tl('الملخص')}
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
                        className="ta-td sticky z-10 px-1.5 border-e-2 border-border shadow-[4px_0_12px_-2px_rgba(0,0,0,0.06)] dark:shadow-[4px_0_12px_-2px_rgba(0,0,0,0.25)]"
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
                        const display = getShiftCellDisplay(val, isAbsent);

                        return (
                          <td
                            key={d}
                            className={getShiftCellClassName(isToday, isWeekend, isEditing, canEdit)}
                            style={{ minWidth: 44 }}
                          >
                            {isEditing ? (
                              <Select
                                open
                                value={getSelectValue(val, isAbsent) || '__empty_shift__'}
                                onValueChange={(v) => {
                                  if (v === '__empty_shift__') {
                                    commitAttendance(cellKey, null);
                                  } else {
                                    commitAttendance(cellKey, Number(v));
                                  }
                                }}
                              >
                                  <SelectTrigger className="h-7 w-full p-1 text-xs">
                                    <SelectValue placeholder={display ? display.label : '—'} />
                                  </SelectTrigger>
                                <SelectContent dir="rtl">
                                  <SelectItem value="1">{tl('حاضر (1)')}</SelectItem>
                                  <SelectItem value="0">{tl('غائب (0)')}</SelectItem>
                                  <SelectItem value="-1">{tl('إجازة براتب')}</SelectItem>
                                  <SelectItem value="-2">{tl('إجازة مرضى')}</SelectItem>
                                  <SelectItem value="__empty_shift__">{tl('فاضي (مسح)')}</SelectItem>
                                </SelectContent>
                              </Select>
                            ) : (
                              <Button variant="ghost"
                                type="button"
                                disabled={!canEdit}
                                onClick={() => handleCellClick(emp.id, d)}
                                className="w-full h-7 text-xs p-0 text-center font-semibold rounded hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                              >
                                {display ? (
                                  <span className={display.colorClass}>{display.label}</span>
                                ) : (
                                  <span className="text-muted-foreground/20">·</span>
                                )}
                              </Button>
                            )}
                          </td>
                        );
                      })}

                      {/* Summary column */}
                      <td
                        className="ta-td sticky end-0 z-10 border-s-2 border-border bg-muted"
                        style={{ minWidth: 80 }}
                      >
                        <div className="flex flex-col items-center leading-tight">
                          <div className="flex items-center gap-0.5 tabular-nums">
                            <span className="text-success font-bold text-xs">{presentTotal}</span>
                            {leaveTotal > 0 && (
                              <>
                                <span className="text-muted-foreground/40 text-xs">+</span>
                                <span className="text-info font-bold text-xs">{tl('{{leaveTotal}}ج', { leaveTotal })}</span>
                              </>
                            )}
                            <span className="text-muted-foreground/50 text-xs">/{days}</span>
                          </div>
                        </div>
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
                  <td className="ta-td sticky z-10 px-1.5 font-bold border-e-2 border-border text-foreground bg-muted shadow-[4px_0_12px_-2px_rgba(0,0,0,0.06)] dark:shadow-[4px_0_12px_-2px_rgba(0,0,0,0.25)]" style={{ insetInlineStart: 36, minWidth: 132 }}>
                    {tl('الإجمالي')}
                  </td>
                  {dayArr.map((d) => {
                    const presentCount = filteredEmployees.reduce((s, e) => s + (getVal(e.id, d) > 0 ? 1 : 0), 0);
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
                            <span className="font-bold text-success text-xs">{presentCount}</span>
                          ) : (
                            <span className="text-muted-foreground/30 text-xs">0</span>
                          )}
                          {leaveCount > 0 && (
                            <span className="text-info text-xs">{tl('{{leaveCount}}ج', { leaveCount })}</span>
                          )}
                        </div>
                      </td>
                    );
                  })}
                  <td className="ta-td sticky end-0 z-10 px-1.5 font-bold text-primary border-s-2 border-border bg-muted" style={{ minWidth: 80 }}>
                    {grandTotal}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground px-1">
        <span className="flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-full bg-success inline-block" />{' '}{tl('حاضر')}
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
        <span className="text-muted-foreground/60">{tl('• ج = أيام إجازة (لا تُحسب في الحاضر)')}</span>
        <span className="text-muted-foreground/60">{tl('• اضغط على الخلية لتغيير الحالة')}</span>
      </div>
    </div>
  );
}

export { ATTENDANCE_LABELS };
