import type React from 'react';
import { tl } from '@app/i18n/literals';
import { parseImportCell } from './hoursGrid';

export function getShiftDayHeaderClass(isToday: boolean, isWeekend: boolean): string {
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
export type ShiftGrid = Record<string, number>;

export function parseCellToAttendance(cellValue: string): number | null {
  if (cellValue === 'حاضر' || cellValue === '1' || cellValue === 'present') return 1;
  if (cellValue === 'غائب' || cellValue === '0' || cellValue === 'absent') return 0;
  if (cellValue === 'إجازة براتب' || cellValue === 'paid_leave' || cellValue === '-1' || cellValue === 'إجازة') return -1;
  if (cellValue === 'إجازة مرضى' || cellValue === 'sick_leave' || cellValue === '-2' || cellValue === 'مرضى') return -2;
  return null;
}

export function resolveEmployeeId(empName: string, nameMap: Map<string, string>): string | null {
  return nameMap.get(empName) ?? nameMap.get(empName.replaceAll(/\s+/g, ' ')) ?? null;
}

export function processImportRows(
  matrix: unknown[][],
  dayArr: number[],
  nameMap: Map<string, string>,
  setGrid: React.Dispatch<React.SetStateAction<ShiftGrid>>,
  mode: 'attendance' | 'hours' = 'attendance',
  defaultHours: number | null = null,
): { imported: number; skipped: number; errors: string[]; warnings: string[] } {
  let imported = 0;
  let skipped = 0;
  const errors: string[] = [];
  const warnings: string[] = [];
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
    let skippedPresent = 0;
    for (let idx = 0; idx < dayArr.length; idx++) {
      const d = dayArr[idx];
      const cellValue = String((row as string[])[idx + 1] ?? '').trim();
      const key = `${empId}::${d}`;
      const parsed = parseImportCell(cellValue, mode, defaultHours);
      if (parsed === 'skip-present') {
        skippedPresent++;
      } else if (parsed !== null) {
        setGrid(prev => ({ ...prev, [key]: parsed }));
        imported++;
      }
    }
    if (skippedPresent > 0) {
      warnings.push(tl('صف {{value}}: "{{empName}}" — تم تجاهل {{count}} خانة «حاضر» لأن المنصة بدون ساعات يوم افتراضية؛ اكتب عدد الساعات', {
        value: rowIdx + 1, empName, count: skippedPresent,
      }));
    }
  }
  return { imported, skipped, errors, warnings };
}

export function getSelectValue(val: number, isAbsent: boolean): string {
  if (val === -1) return '-1';
  if (val === -2) return '-2';
  if (val > 0) return '1';
  if (isAbsent) return '0';
  return '';
}

export type CellDisplay = { label: string; colorClass: string } | null;

export function getShiftCellDisplay(val: number, isAbsent: boolean): CellDisplay {
  if (val === -1) return { label: tl('إجازة'), colorClass: 'text-info' };
  if (val === -2) return { label: tl('مرضى'), colorClass: 'text-warning' };
  if (val > 0) return { label: tl('حاضر'), colorClass: 'text-success' };
  if (isAbsent) return { label: tl('غائب'), colorClass: 'text-destructive' };
  return null;
}

export function getShiftCellClassName(isToday: boolean, isWeekend: boolean, isEditing: boolean, canEdit: boolean): string {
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
}

export function buildGridFromShifts(shifts: ShiftRow[]): ShiftGrid {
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

export function gridToShiftRows(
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
