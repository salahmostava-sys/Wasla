import type { WorkType } from '@shared/types/shifts';

export type Employee = {
  id: string;
  name: string;
  salary_type?: string;
  status?: string;
  sponsorship_status?: string | null;
  probation_end_date?: string | null;
  city?: string | null;
  platform_accounts?: unknown[];
  telegram_chat_id?: number | null;
  telegram_notifications_enabled?: boolean | null;
  // NOTE: there is no employee_target_orders column on employees. The per-employee
  // target lives on app_targets(app_id, month_year) — resolve it with
  // resolveEmployeeTarget() from dailyAppReportModel, never off the employee row.
  identity_id?: string | null;
  is_active?: boolean;
  avatar_url?: string | null;
  created_at?: string;
  updated_at?: string;
};

export type App = {
  id: string;
  name: string;
  name_en?: string | null;
  brand_color?: string;
  text_color?: string;
  logo_url?: string | null;
  work_type?: WorkType | null;
  created_at?: string;
  updated_at?: string;
};

export type DailyData = Record<string, number>;

export type AppTargetRow = { app_id: string; target_orders: number };

export type EmployeeAppAssignmentRow = { employee_id: string; app_id: string };

export type OrderRawRow = { employee_id: string; app_id: string; date: string; orders_count: number };

export type OrdersEmployeeSortField = 'name' | 'total' | `app:${string}`;
