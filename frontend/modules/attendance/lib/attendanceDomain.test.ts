import { describe, expect, it } from 'vitest';
import {
  buildAttendanceGridData,
  filterEmployeesBySearchAndApp,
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
      expect(emp1?.summary.totalHours).toBe(16); // (1 present + 1 late) * 8

      const emp2 = grid.find((e) => e.id === 'emp-2');
      expect(emp2?.summary.leaveCount).toBe(1);
      expect(emp2?.summary.totalHours).toBe(0);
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
