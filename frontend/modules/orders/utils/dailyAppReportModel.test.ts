import { describe, expect, it } from 'vitest';

import { ALL_APPS_REPORT_ID, buildDailyAppReportRows, resolveEmployeeTarget } from './dailyAppReportModel';

describe('buildDailyAppReportRows', () => {
  it('aggregates all platforms but uses each employee assigned platform target', () => {
    const rows = buildDailyAppReportRows({
      employees: [
        { id: 'emp-1', name: 'أحمد', salary_type: 'monthly', status: 'active', sponsorship_status: null },
        { id: 'emp-2', name: 'محمد', salary_type: 'monthly', status: 'active', sponsorship_status: null },
      ],
      apps: [
        { id: 'keeta', name: 'كيتا', name_en: 'Keeta' },
        { id: 'hunger', name: 'هنقر', name_en: 'Hunger' },
      ],
      selectedAppId: ALL_APPS_REPORT_ID,
      data: {
        'emp-1::keeta::1': 10,
        'emp-1::hunger::1': 5,
        'emp-1::keeta::2': 10,
        'emp-1::hunger::2': 5,
        'emp-2::hunger::1': 10,
        'emp-2::hunger::2': 10,
      },
      targets: [
        { app_id: 'keeta', target_orders: 1000, employee_target_orders: 70 },
        { app_id: 'hunger', target_orders: 500, employee_target_orders: 50 },
      ],
      employeeAppIdsByApp: {
        keeta: new Set(['emp-1']),
        hunger: new Set(['emp-2']),
      },
      year: 2026,
      month: 7,
      startDay: 1,
      endDay: 4,
      today: new Date(2026, 6, 2),
    });

    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      empId: 'emp-1',
      total: 30,
      employeeTarget: 70,
      remaining: 40,
      projectedTotal: 60,
      expectedToReachTarget: false,
    });
    expect(rows[0]?.achievementPercentage).toBeCloseTo(42.86, 2);
    expect(rows[0]?.dailyVals).toEqual([15, 15, 0, 0]);
    expect(rows[1]).toMatchObject({
      empId: 'emp-2',
      total: 20,
      employeeTarget: 50,
      remaining: 30,
      achievementPercentage: 40,
      projectedTotal: 40,
      expectedToReachTarget: false,
    });
  });

  it('projects full month performance based on active working days even when target is reached', () => {
    const rows = buildDailyAppReportRows({
      employees: [
        { id: 'emp-1', name: 'مزمل', salary_type: 'monthly', status: 'active', sponsorship_status: null },
      ],
      apps: [{ id: 'keeta', name: 'كيتا', name_en: 'Keeta' }],
      selectedAppId: 'keeta',
      data: {
        'emp-1::keeta::1': 24,
        'emp-1::keeta::2': 24,
      },
      targets: [{ app_id: 'keeta', target_orders: 500, employee_target_orders: 30 }],
      employeeAppIdsByApp: { keeta: new Set(['emp-1']) },
      year: 2026,
      month: 7,
      startDay: 1,
      endDay: 30,
      today: new Date(2026, 6, 2),
    });

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      empId: 'emp-1',
      total: 48,
      employeeTarget: 30,
      remaining: 0,
      projectedTotal: 720,
      expectedToReachTarget: true,
    });
  });
});

describe('resolveEmployeeTarget', () => {
  // Both employees work both platforms; emp-1 is assigned to keeta, emp-2 to hunger.
  const data = {
    'emp-1::keeta::1': 10,
    'emp-1::hunger::1': 5,
    'emp-2::hunger::1': 10,
    'emp-2::keeta::1': 1,
  };
  const appIds = ['keeta', 'hunger'];
  const dayNumbers = [1];
  const employeeAppIdsByApp = {
    keeta: new Set(['emp-1']),
    hunger: new Set(['emp-2']),
  };
  const targets = [
    { app_id: 'keeta', target_orders: 1000, employee_target_orders: 70 },
    { app_id: 'hunger', target_orders: 500, employee_target_orders: 50 },
  ];

  it('reads the target of the platform the employee is assigned to', () => {
    expect(resolveEmployeeTarget({
      employeeId: 'emp-1', appIds, data, dayNumbers, targets, employeeAppIdsByApp,
    })).toBe(70);
    expect(resolveEmployeeTarget({
      employeeId: 'emp-2', appIds, data, dayNumbers, targets, employeeAppIdsByApp,
    })).toBe(50);
  });

  it('agrees with the on-screen report for the same inputs', () => {
    // The Telegram daily message and the Daily App Report must never disagree.
    const rows = buildDailyAppReportRows({
      employees: [
        { id: 'emp-1', name: 'أحمد', salary_type: 'monthly', status: 'active', sponsorship_status: null },
      ],
      apps: [{ id: 'keeta', name: 'كيتا' }, { id: 'hunger', name: 'هنقر' }],
      selectedAppId: ALL_APPS_REPORT_ID,
      data,
      targets,
      employeeAppIdsByApp,
      year: 2026,
      month: 7,
      startDay: 1,
      endDay: 1,
      today: new Date(2026, 6, 1),
    });

    expect(rows[0]?.employeeTarget).toBe(resolveEmployeeTarget({
      employeeId: 'emp-1', appIds, data, dayNumbers, targets, employeeAppIdsByApp,
    }));
  });

  it('returns null when the month has no configured target', () => {
    // Callers must skip rather than substitute an invented target figure.
    expect(resolveEmployeeTarget({
      employeeId: 'emp-1', appIds, data, dayNumbers, targets: [], employeeAppIdsByApp,
    })).toBeNull();
    expect(resolveEmployeeTarget({
      employeeId: 'emp-1',
      appIds,
      data,
      dayNumbers,
      targets: [{ app_id: 'keeta', target_orders: 1000, employee_target_orders: null }],
      employeeAppIdsByApp,
    })).toBeNull();
  });
});
