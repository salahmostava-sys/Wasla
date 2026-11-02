import { supabase } from '@services/supabase/client';
import { toServiceError } from '@services/serviceError';
import { orderService } from '@services/orderService';
import type { App, Employee, EmployeeAppAssignmentRow } from '@services/types/orders';

type SpreadsheetEmployeeRow = Employee & {
  employee_apps?: Array<{ app_id: string | null }> | null;
};

type SpreadsheetBase = {
  employees: Employee[];
  apps: App[];
  employeeApps: EmployeeAppAssignmentRow[];
};

const PAGE_SIZE = 1000;

async function getEmployeesWithAssignments(): Promise<{
  employees: Employee[];
  employeeApps: EmployeeAppAssignmentRow[];
}> {
  const employees: Employee[] = [];
  const employeeApps: EmployeeAppAssignmentRow[] = [];
  let offset = 0;

  while (true) {
    const { data, error } = await supabase
      .from('employees')
      .select('id, name, city, salary_type, status, sponsorship_status, probation_end_date, telegram_chat_id, telegram_notifications_enabled, employee_apps(app_id)')
      .order('name')
      .order('id')
      .range(offset, offset + PAGE_SIZE - 1);

    if (error) {
      throw toServiceError(error, 'ordersSpreadsheetService.getEmployeesWithAssignments');
    }

    const rows = (data ?? []) as SpreadsheetEmployeeRow[];
    for (const row of rows) {
      const { employee_apps: assignments, ...employee } = row;
      employees.push(employee);

      for (const assignment of assignments ?? []) {
        if (!assignment.app_id) continue;
        employeeApps.push({ employee_id: employee.id, app_id: assignment.app_id });
      }
    }

    if (rows.length < PAGE_SIZE) break;
    offset += PAGE_SIZE;
  }

  return { employees, employeeApps };
}

export const ordersSpreadsheetService = {
  /**
   * Keeps unassigned employees/apps while loading assignments through the FK
   * relation. App visibility uses the same monthly overrides as the Apps page.
   */
  getBase: async (monthYear: string): Promise<SpreadsheetBase> => {
    const [{ employees, employeeApps }, apps] = await Promise.all([
      getEmployeesWithAssignments(),
      orderService.getActiveApps(monthYear),
    ]);

    return { employees, apps, employeeApps };
  },
};
