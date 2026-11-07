import type { Employee, CellData } from '../components/MonthlyRecord';

export type EmployeeGridRow = Employee & {
  recordByDay: Record<number, CellData>;
  summary: {
    presentCount: number;
    absentCount: number;
    leaveCount: number;
    sickCount: number;
    lateCount: number;
    totalHours: number;
  };
};

export function buildAttendanceGridData(
  employees: Employee[],
  attendanceRows: CellData[]
): EmployeeGridRow[] {
  return employees.map((emp) => {
    const empRows = attendanceRows.filter((r) => r.employee_id === emp.id);
    const recordByDay: Record<number, CellData> = {};
    let presentCount = 0, absentCount = 0, leaveCount = 0, sickCount = 0, lateCount = 0;
    
    empRows.forEach(r => {
      const day = Number.parseInt(r.date.split('-')[2], 10);
      recordByDay[day] = r;
      if (r.status === 'present') presentCount++;
      if (r.status === 'absent') absentCount++;
      if (r.status === 'leave') leaveCount++;
      if (r.status === 'sick') sickCount++;
      if (r.status === 'late') lateCount++;
    });
    
    return { 
      ...emp, 
      recordByDay, 
      summary: { 
        presentCount, 
        absentCount, 
        leaveCount, 
        sickCount, 
        lateCount, 
        totalHours: (presentCount + lateCount) * 8 
      } 
    };
  });
}

type AttendanceMonthCache = {
  employees: Employee[];
  attendanceRows: CellData[];
  gridData: EmployeeGridRow[];
};

/**
 * Applies saved cells to the cached month (status `none` = the row was deleted) so a
 * single save does not refetch the whole month. Only the touched employees' grid rows
 * are rebuilt; every other row keeps its object identity, so memoised rows stay put.
 */
export function patchAttendanceMonth<T extends AttendanceMonthCache>(month: T, cells: readonly CellData[]): T {
  if (cells.length === 0) return month;
  const cellKey = (employeeId: string, date: string) => `${employeeId}::${date}`;
  const saved = new Map(cells.map((cell) => [cellKey(cell.employee_id, cell.date), cell]));
  const touchedEmployees = new Set(cells.map((cell) => cell.employee_id));

  const attendanceRows = month.attendanceRows.filter((row) => !saved.has(cellKey(row.employee_id, row.date)));
  for (const cell of saved.values()) {
    if (cell.status !== 'none') attendanceRows.push(cell);
  }

  const touchedRows = new Map(
    buildAttendanceGridData(
      month.employees.filter((emp) => touchedEmployees.has(emp.id)),
      attendanceRows.filter((row) => touchedEmployees.has(row.employee_id)),
    ).map((row) => [row.id, row]),
  );
  const gridData = month.gridData.map((row) => touchedRows.get(row.id) ?? row);

  return { ...month, attendanceRows, gridData };
}

export function filterEmployeesBySearchAndApp<T extends { id: string; name: string }>(
  items: T[],
  searchQuery: string,
  appId: string,
  employeeApps: { app_id: string; employee_id: string }[]
): T[] {
  let result = items;
  if (searchQuery) {
    const q = searchQuery.toLowerCase();
    result = result.filter(r => r.name.toLowerCase().includes(q));
  }
  if (appId !== 'all') {
    const empIdsWithApp = new Set(
      employeeApps
        .filter(ea => ea.app_id === appId)
        .map(ea => ea.employee_id)
    );
    result = result.filter(r => empIdsWithApp.has(r.id));
  }
  return result;
}

export const STATUS_AR_CHAR_MAP: Record<string, string> = {
  present: 'ح',
  absent: 'غ',
  leave: 'ج',
  sick: 'م',
  late: 'ت',
  none: '-',
};

export function mapCharToAttendanceStatus(val?: string | number | null): 'present' | 'absent' | 'leave' | 'sick' | 'late' | 'none' {
  if (val === undefined || val === null) return 'none';
  const str = String(val).trim().toLowerCase();
  if (!str || str === '-') return 'none';

  if (str === 'ح' || str === 'p' || str === 'حاضر' || str === 'present') return 'present';
  if (str === 'غ' || str === 'a' || str === 'غائب' || str === 'absent') return 'absent';
  if (str === 'ج' || str === 'l' || str === 'إجازة' || str === 'اجازة' || str === 'leave') return 'leave';
  if (str === 'م' || str === 's' || str === 'مرضي' || str === 'sick') return 'sick';
  if (str === 'ت' || str === 't' || str === 'تأخير' || str === 'تاخير' || str === 'late') return 'late';

  return 'none';
}

export function buildAttendanceMatrixSheetData(
  employees: Array<{ id: string; name: string }>,
  attendanceRows: Array<{ employee_id: string; date: string; status: string; note?: string | null }>,
  daysInMonth: number,
  isTemplateOnly = false
): Array<Array<string>> {
  const daysHeader = Array.from({ length: daysInMonth }, (_, i) => String(i + 1));
  const headerRow = ['اسم الموظف', ...daysHeader];

  const recordMap = new Map<string, Map<number, string>>();
  if (!isTemplateOnly) {
    attendanceRows.forEach((r) => {
      const dayNum = Number.parseInt(r.date.split('-')[2], 10);
      if (!Number.isNaN(dayNum) && dayNum >= 1 && dayNum <= daysInMonth) {
        if (!recordMap.has(r.employee_id)) {
          recordMap.set(r.employee_id, new Map());
        }
        const char = STATUS_AR_CHAR_MAP[r.status] || '-';
        recordMap.get(r.employee_id)?.set(dayNum, char);
      }
    });
  }

  const rows = employees.map((emp) => {
    const empDayMap = recordMap.get(emp.id);
    const dayCells = Array.from({ length: daysInMonth }, (_, i) => {
      const dayNum = i + 1;
      return empDayMap?.get(dayNum) || '-';
    });
    return [emp.name, ...dayCells];
  });

  return [headerRow, ...rows];
}

export interface ParsedAttendanceImportRow {
  employeeName: string;
  date: string;
  status: 'present' | 'absent' | 'leave' | 'sick' | 'late' | 'none';
}

// eslint-disable-next-line sonarjs/cognitive-complexity
export function parseAttendanceImportMatrix(
  jsonRows: Array<Array<string | number | undefined | null>>,
  yearStr: string,
  monthStr: string,
  daysInMonth: number,
  invalidRows: Array<{ row: number; column: number; value: string }> = [],
): ParsedAttendanceImportRow[] {
  if (!jsonRows || jsonRows.length === 0) return [];

  const headerRow = jsonRows[0] || [];

  const isMatrixFormat = headerRow.some((col, idx) => {
    if (idx === 0) return false;
    const str = String(col ?? '').trim();
    const num = Number.parseInt(str, 10);
    return !Number.isNaN(num) && num >= 1 && num <= 31;
  });

  const parsedRecords: ParsedAttendanceImportRow[] = [];

  if (isMatrixFormat) {
    const colToDayMap = new Map<number, number>();
    headerRow.forEach((col, idx) => {
      if (idx === 0) return;
      const str = String(col ?? '').trim();
      const num = Number.parseInt(str, 10);
      if (!Number.isNaN(num) && num >= 1 && num <= daysInMonth) {
        colToDayMap.set(idx, num);
      }
    });

    const monthPadded = monthStr.padStart(2, '0');

    for (let r = 1; r < jsonRows.length; r++) {
      const row = jsonRows[r];
      if (!row || row.length === 0) continue;
      const employeeName = String(row[0] ?? '').trim();
      if (!employeeName) continue;

      colToDayMap.forEach((dayNum, colIdx) => {
        const rawVal = row[colIdx];
        const status = mapCharToAttendanceStatus(rawVal);
        if (status === 'none' && String(rawVal ?? '').trim() !== '' && String(rawVal).trim() !== '-') {
          invalidRows.push({ row: r + 1, column: colIdx + 1, value: String(rawVal) });
          return;
        }
        const dayPadded = String(dayNum).padStart(2, '0');
        const dateIso = `${yearStr}-${monthPadded}-${dayPadded}`;
        parsedRecords.push({
          employeeName,
          date: dateIso,
          status,
        });
      });
    }
  } else {
    for (let r = 1; r < jsonRows.length; r++) {
      const row = jsonRows[r];
      if (!row || row.length < 3) continue;
      const employeeName = String(row[0] ?? '').trim();
      const date = String(row[1] ?? '').trim();
      const statusRaw = String(row[2] ?? '').trim();
      if (!employeeName || !date) continue;
      const day = Number(date.slice(8));
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) ||
          !Number.isInteger(day) || day < 1 || day > daysInMonth ||
          date.slice(0, 7) !== `${yearStr}-${monthStr.padStart(2, '0')}`) {
        invalidRows.push({ row: r + 1, column: 2, value: date });
        continue;
      }
      const status = mapCharToAttendanceStatus(statusRaw);
      if (status === 'none' && statusRaw !== '' && statusRaw !== '-') {
        invalidRows.push({ row: r + 1, column: 3, value: statusRaw });
        continue;
      }
      parsedRecords.push({
        employeeName,
        date,
        status,
      });
    }
  }

  return parsedRecords;
}
