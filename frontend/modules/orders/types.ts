export type { App, Employee, EmployeeAppAssignmentRow } from '@services/types/orders';

export type DailyData = Record<string, number>;


export type OrderRawRow = { employee_id: string; app_id: string; date: string; orders_count: number };

export type OrdersEmployeeSortField = 'name' | 'total' | `app:${string}`;
