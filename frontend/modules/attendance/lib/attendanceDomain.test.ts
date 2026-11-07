import { describe, expect, it } from 'vitest';
import {
  buildAttendanceGridData,
  buildAttendanceMatrixSheetData,
  filterEmployeesBySearchAndApp,
  mapCharToAttendanceStatus,
  parseAttendanceImportMatrix,
  patchAttendanceMonth,
} from './attendanceDomain';

describe('attendanceDomain utility', () => {
  describe('buildAttendanceGridData', () => {
    it('aggregates daily status counts and calculates total hours for employees', () => {
      const employees = [
        { id: 'emp-1', name: 'أحمد علي' },
        { id: 'emp-2', name: 'خالد عمر' },
      ];

      const attendanceRows = [
        { id: 'a1', employee_id: 'emp-1', date: '2026-07-01', status: 'present' as const },
        { id: 'a2', employee_id: 'emp-1', date: '2026-07-02', status: 'late' as const },
        { id: 'a3', employee_id: 'emp-1', date: '2026-07-03', status: 'absent' as const },
        { id: 'a4', employee_id: 'emp-2', date: '2026-07-01', status: 'leave' as const },
      ];

      const grid = buildAttendanceGridData(employees, attendanceRows as never);

      expect(grid).toHaveLength(2);

      const emp1 = grid.find((e) => e.id === 'emp-1');
      expect(emp1).toBeDefined();
      expect(emp1?.summary.presentCount).toBe(1);
      expect(emp1?.summary.lateCount).toBe(1);
      expect(emp1?.summary.absentCount).toBe(1);
      expect(emp1?.summary.totalHours).toBe(16);

      const emp2 = grid.find((e) => e.id === 'emp-2');
      expect(emp2?.summary.leaveCount).toBe(1);
      expect(emp2?.summary.totalHours).toBe(0);
    });
  });

  describe('mapCharToAttendanceStatus', () => {
    it('maps Arabic and English characters correctly', () => {
      expect(mapCharToAttendanceStatus('ح')).toBe('present');
      expect(mapCharToAttendanceStatus('P')).toBe('present');
      expect(mapCharToAttendanceStatus('غ')).toBe('absent');
      expect(mapCharToAttendanceStatus('A')).toBe('absent');
      expect(mapCharToAttendanceStatus('ج')).toBe('leave');
      expect(mapCharToAttendanceStatus('م')).toBe('sick');
      expect(mapCharToAttendanceStatus('ت')).toBe('late');
      expect(mapCharToAttendanceStatus('-')).toBe('none');
      expect(mapCharToAttendanceStatus('')).toBe('none');
    });

    it.each([
      [undefined, 'none'],
      [null, 'none'],
      ['unknown', 'none'],
      ['  present  ', 'present'],
      ['غائب', 'absent'],
      ['إجازة', 'leave'],
      ['مرضي', 'sick'],
      ['تاخير', 'late'],
    ] as const)('normalizes spreadsheet value %s to %s', (raw, expected) => {
      expect(mapCharToAttendanceStatus(raw)).toBe(expected);
    });
  });

  describe('buildAttendanceMatrixSheetData', () => {
    it('generates a matrix table matching the monthly screen grid layout', () => {
      const employees = [
        { id: 'emp-1', name: 'أحسن علي محمد أمير' },
        { id: 'emp-2', name: 'أحمد جميل' },
      ];
      const attendanceRows = [
        { employee_id: 'emp-1', date: '2026-07-01', status: 'present' },
        { employee_id: 'emp-1', date: '2026-07-02', status: 'absent' },
        { employee_id: 'emp-2', date: '2026-07-02', status: 'leave' },
      ];

      const sheet = buildAttendanceMatrixSheetData(employees, attendanceRows, 31, false);

      expect(sheet).toHaveLength(3); // 1 header + 2 employees
      expect(sheet[0]).toEqual(['اسم الموظف', ...Array.from({ length: 31 }, (_, i) => String(i + 1))]);

      // Employee 1: Day 1 = 'ح', Day 2 = 'غ'
      expect(sheet[1][0]).toBe('أحسن علي محمد أمير');
      expect(sheet[1][1]).toBe('ح');
      expect(sheet[1][2]).toBe('غ');
      expect(sheet[1][3]).toBe('-');

      // Employee 2: Day 2 = 'ج'
      expect(sheet[2][0]).toBe('أحمد جميل');
      expect(sheet[2][2]).toBe('ج');
    });

    it('generates a blank template matrix table when isTemplateOnly is true', () => {
      const employees = [{ id: 'emp-1', name: 'أحسن علي محمد أمير' }];
      const attendanceRows = [{ employee_id: 'emp-1', date: '2026-07-01', status: 'present' }];

      const sheet = buildAttendanceMatrixSheetData(employees, attendanceRows, 31, true);

      expect(sheet[1][1]).toBe('-'); // Blank dash for template
    });

    it('ignores out-of-month dates and falls back to a blank marker for unknown statuses', () => {
      const sheet = buildAttendanceMatrixSheetData(
        [{ id: 'emp-1', name: 'أحمد' }],
        [
          { employee_id: 'emp-1', date: '2026-07-00', status: 'present' },
          { employee_id: 'emp-1', date: '2026-07-32', status: 'present' },
          { employee_id: 'emp-1', date: '2026-07-01', status: 'unexpected' },
        ],
        31,
      );

      expect(sheet[1][1]).toBe('-');
      expect(sheet[1]).toHaveLength(32);
    });
  });

  describe('parseAttendanceImportMatrix', () => {
    it('parses matrix format excel sheet correctly into daily status records', () => {
      const jsonRows = [
        ['اسم الموظف', '1', '2', '3'],
        ['أحسن علي محمد أمير', 'ح', 'غ', '-'],
        ['أحمد جميل', '-', 'ج', 'م'],
      ];

      const records = parseAttendanceImportMatrix(jsonRows, '2026', '07', 31);

      expect(records).toContainEqual({ employeeName: 'أحسن علي محمد أمير', date: '2026-07-01', status: 'present' });
      expect(records).toContainEqual({ employeeName: 'أحسن علي محمد أمير', date: '2026-07-02', status: 'absent' });
      expect(records).toContainEqual({ employeeName: 'أحمد جميل', date: '2026-07-02', status: 'leave' });
      expect(records).toContainEqual({ employeeName: 'أحمد جميل', date: '2026-07-03', status: 'sick' });
    });

    it('skips unknown codes and reports their spreadsheet coordinates without treating them as deletions', () => {
      const invalid: Array<{ row: number; column: number; value: string }> = [];
      const records = parseAttendanceImportMatrix(
        [['اسم الموظف', '1', '2'], ['أحمد', 'خطأ', 'ح']], '2026', '07', 31, invalid,
      );
      expect(records).toEqual([{ employeeName: 'أحمد', date: '2026-07-02', status: 'present' }]);
      expect(invalid).toEqual([{ row: 2, column: 2, value: 'خطأ' }]);
    });

    it('P03 rejects invalid and out-of-month legacy dates without changing attendance', () => {
      const invalid: Array<{ row: number; column: number; value: string }> = [];
      const records = parseAttendanceImportMatrix([
        ['الاسم', 'التاريخ', 'الحالة'],
        ['أحمد', '2026-08-01', 'ح'],
        ['أحمد', '2026-07-32', '-'],
        ['أحمد', '2026-07-02', 'ح'],
      ], '2026', '07', 31, invalid);
      expect(records).toEqual([{ employeeName: 'أحمد', date: '2026-07-02', status: 'present' }]);
      expect(invalid).toEqual([
        { row: 2, column: 2, value: '2026-08-01' },
        { row: 3, column: 2, value: '2026-07-32' },
      ]);
    });

    it('parses legacy row-based sheets while skipping incomplete rows', () => {
      const jsonRows = [
        ['اسم الموظف', 'التاريخ', 'الحالة'],
        ['أحمد علي', '2026-07-02', 'تأخير'],
        ['', '2026-07-03', 'ح'],
        ['خالد عمر'],
        ['خالد عمر', '2026-07-04', 'present'],
      ];

      expect(parseAttendanceImportMatrix(jsonRows, '2026', '07', 31)).toEqual([
        { employeeName: 'أحمد علي', date: '2026-07-02', status: 'late' },
        { employeeName: 'خالد عمر', date: '2026-07-04', status: 'present' },
      ]);
    });
  });

  describe('filterEmployeesBySearchAndApp', () => {
    const items = [
      { id: 'emp-1', name: 'أحمد علي' },
      { id: 'emp-2', name: 'خالد عمر' },
    ];

    const employeeApps = [
      { employee_id: 'emp-1', app_id: 'app-toyou' },
      { employee_id: 'emp-2', app_id: 'app-hunger' },
    ];

    it('filters by search query', () => {
      const res = filterEmployeesBySearchAndApp(items, 'أحمد', 'all', employeeApps);
      expect(res).toHaveLength(1);
      expect(res[0].id).toBe('emp-1');
    });

    it('filters by appId', () => {
      const res = filterEmployeesBySearchAndApp(items, '', 'app-hunger', employeeApps);
      expect(res).toHaveLength(1);
      expect(res[0].id).toBe('emp-2');
    });
  });
});

describe('patchAttendanceMonth', () => {
  const employees = [
    { id: 'emp-1', name: 'A' },
    { id: 'emp-2', name: 'B' },
  ];
  const cell = (employee_id: string, date: string, status: 'present' | 'absent' | 'none') => ({
    employee_id, date, status, note: null, check_in: null, check_out: null,
  });
  const month = (rows: ReturnType<typeof cell>[]) => ({
    employees,
    attendanceRows: rows,
    gridData: buildAttendanceGridData(employees, rows),
  });

  it('replaces, adds and deletes cells and rebuilds only the touched rows', () => {
    const before = month([cell('emp-1', '2026-07-01', 'present'), cell('emp-2', '2026-07-01', 'present')]);

    const after = patchAttendanceMonth(before, [
      cell('emp-1', '2026-07-01', 'absent'),
      cell('emp-1', '2026-07-02', 'present'),
    ]);

    expect(after.gridData).toEqual(buildAttendanceGridData(employees, [
      cell('emp-2', '2026-07-01', 'present'),
      cell('emp-1', '2026-07-01', 'absent'),
      cell('emp-1', '2026-07-02', 'present'),
    ]));
    expect(after.gridData[1]).toBe(before.gridData[1]);
    expect(before.gridData[0].summary.presentCount).toBe(1);

    const cleared = patchAttendanceMonth(after, [cell('emp-1', '2026-07-01', 'none')]);
    expect(cleared.gridData[0].recordByDay[1]).toBeUndefined();
    expect(cleared.gridData[0].summary).toMatchObject({ presentCount: 1, absentCount: 0 });
  });
});
