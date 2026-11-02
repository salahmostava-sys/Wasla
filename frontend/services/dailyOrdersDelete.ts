import { supabase } from '@services/supabase/client';
import { toServiceError } from '@services/serviceError';
import { monthBounds, type MonthKey } from '@shared/lib/businessMonth';

export interface DailyOrdersDeleteFilter {
  employeeId?: string;
  appId?: string;
}

/**
 * Deletes daily_orders rows of one business month, scoped by employee and/or app.
 * Returns the number of deleted rows.
 *
 * At least one filter is required: an empty filter would wipe every order of the month.
 * The month is validated before any Supabase call (monthBounds throws RangeError).
 */
export async function deleteDailyOrdersInMonth(
  filter: DailyOrdersDeleteFilter,
  month: MonthKey,
  label: string,
): Promise<number> {
  const { employeeId, appId } = filter;
  if (!employeeId && !appId) {
    throw new RangeError('deleteDailyOrdersInMonth requires an employeeId or appId filter');
  }
  const { from, to } = monthBounds(month);

  let query = supabase.from('daily_orders').delete({ count: 'exact' });
  if (employeeId) query = query.eq('employee_id', employeeId);
  if (appId) query = query.eq('app_id', appId);

  const { error, count } = await query.gte('date', from).lte('date', to);
  if (error) throw toServiceError(error, label);
  return count || 0;
}
