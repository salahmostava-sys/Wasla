import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryBuilder, type MockQueryResult } from '@shared/test/mocks/supabaseClientMock';

const { tableResults, fromMock } = vi.hoisted(() => {
  const tableResultsLocal: Record<string, MockQueryResult> = {};
  return {
    tableResults: tableResultsLocal,
    fromMock: vi.fn((table: string) =>
      createQueryBuilder(tableResultsLocal[table] ?? { data: null, error: null }),
    ),
  };
});

vi.mock('@services/supabase/client', () => ({
  supabase: { from: fromMock },
}));

import { ordersSpreadsheetService } from './ordersSpreadsheetService';

describe('ordersSpreadsheetService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const key of Object.keys(tableResults)) Reflect.deleteProperty(tableResults, key);
    fromMock.mockImplementation((table: string) =>
      createQueryBuilder(tableResults[table] ?? { data: null, error: null }),
    );
  });

  it('loads monthly spreadsheet base and preserves unassigned records', async () => {
    tableResults.employees = {
      data: [
        {
          id: 'emp-1',
          name: 'Assigned Rider',
          city: 'makkah',
          salary_type: 'orders',
          status: 'active',
          sponsorship_status: null,
          probation_end_date: null,
          telegram_chat_id: null,
          telegram_notifications_enabled: false,
          employee_apps: [{ app_id: 'app-1' }, { app_id: 'app-2' }],
        },
        {
          id: 'emp-2',
          name: 'Unassigned Rider',
          city: 'jeddah',
          salary_type: 'orders',
          status: 'active',
          sponsorship_status: null,
          probation_end_date: null,
          telegram_chat_id: null,
          telegram_notifications_enabled: false,
          employee_apps: [],
        },
      ],
      error: null,
    };
    tableResults.apps = {
      data: [
        { id: 'app-1', name: 'App One', name_en: null, logo_url: null, work_type: 'orders', is_active: true },
        { id: 'app-3', name: 'Unassigned App', name_en: null, logo_url: null, work_type: 'orders', is_active: true },
      ],
      error: null,
    };

    const result = await ordersSpreadsheetService.getBase('2026-10');

    expect(result.employees.map((employee) => employee.id)).toEqual(['emp-1', 'emp-2']);
    expect(result.apps.map((app) => app.id)).toEqual(['app-1', 'app-3']);
    expect(result.employeeApps).toEqual([
      { employee_id: 'emp-1', app_id: 'app-1' },
      { employee_id: 'emp-1', app_id: 'app-2' },
    ]);
    expect(fromMock).toHaveBeenCalledTimes(3);
    expect(fromMock).toHaveBeenCalledWith('employees');
    expect(fromMock).toHaveBeenCalledWith('apps');
    expect(fromMock).not.toHaveBeenCalledWith('employee_apps');
  });

  it('preserves every employee_apps relation without introducing a status filter', async () => {
    tableResults.employees = {
      data: [
        {
          id: 'emp-1',
          name: 'Rider',
          employee_apps: [{ app_id: 'app-active' }, { app_id: 'app-historical' }],
        },
      ],
      error: null,
    };
    tableResults.apps = { data: [], error: null };

    const result = await ordersSpreadsheetService.getBase('2026-10');

    expect(result.employeeApps).toEqual([
      { employee_id: 'emp-1', app_id: 'app-active' },
      { employee_id: 'emp-1', app_id: 'app-historical' },
    ]);
  });

  it('paginates employee reference data beyond 1000 rows while keeping app loading bounded', async () => {
    const firstPage = Array.from({ length: 1000 }, (_, index) => ({
      id: `emp-${index}`,
      name: `Rider ${index}`,
      employee_apps: index === 0 ? [{ app_id: 'app-1' }] : [],
    }));
    const secondPage = [{ id: 'emp-1000', name: 'Rider 1000', employee_apps: [] }];
    let employeePage = 0;

    fromMock.mockImplementation((table: string) => {
      if (table === 'employees') {
        const data = employeePage++ === 0 ? firstPage : secondPage;
        return createQueryBuilder({ data, error: null });
      }
      if (table === 'apps') {
        return createQueryBuilder({
          data: [{ id: 'app-1', name: 'App One', name_en: null, logo_url: null, work_type: 'orders', is_active: true }],
          error: null,
        });
      }
      return createQueryBuilder({ data: null, error: null });
    });

    const result = await ordersSpreadsheetService.getBase('2026-10');

    expect(result.employees).toHaveLength(1001);
    expect(result.employeeApps).toEqual([{ employee_id: 'emp-0', app_id: 'app-1' }]);
    expect(employeePage).toBe(2);
    expect(fromMock.mock.calls.filter(([table]) => table === 'apps')).toHaveLength(1);
    expect(fromMock.mock.calls.filter(([table]) => table === 'employee_apps')).toHaveLength(0);
  });

  it('propagates employee read failures', async () => {
    tableResults.employees = { data: null, error: new Error('employees unavailable') };
    tableResults.apps = { data: [], error: null };

    await expect(ordersSpreadsheetService.getBase('2026-10')).rejects.toThrow('employees unavailable');
  });

  it('uses monthly activation when loading a hybrid app for the orders grid', async () => {
    tableResults.employees = { data: [], error: null };
    tableResults.apps = { data: [
      { id: 'hybrid', name: 'Hybrid', work_type: 'hybrid', is_active: false },
      { id: 'disabled', name: 'Disabled', work_type: 'orders', is_active: true },
    ], error: null };
    tableResults.app_monthly_activations = { data: [
      { app_id: 'hybrid', is_active: true },
      { app_id: 'disabled', is_active: false },
    ], error: null };

    const result = await ordersSpreadsheetService.getBase('2026-10');

    expect(result.apps.map((app) => app.id)).toEqual(['hybrid']);
    expect(result.apps[0].work_type).toBe('hybrid');
  });

  it('propagates active-app read failures', async () => {
    tableResults.employees = { data: [], error: null };
    tableResults.apps = { data: null, error: new Error('apps unavailable') };

    await expect(ordersSpreadsheetService.getBase('2026-10')).rejects.toThrow('apps unavailable');
  });
});
