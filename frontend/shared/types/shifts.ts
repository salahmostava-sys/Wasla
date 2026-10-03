export type WorkType = 'orders' | 'shift' | 'hybrid';

export interface AppHybridRule {
  id: string;
  app_id: string;
  min_hours_for_shift: number;
  shift_rate: number;
  fallback_to_orders: boolean;
  created_at: string | null;
  updated_at: string | null;
}

export interface ShiftFilter {
  employeeId?: string;
  appId?: string;
  date?: string;
  monthYear?: string;
}
