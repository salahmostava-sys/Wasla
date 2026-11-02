import { supabase } from '@services/supabase/client';
import { toServiceError } from '@services/serviceError';
import { monthBounds, type MonthKey } from '@shared/lib/businessMonth';

export interface DailyOrdersDeleteFilter {
  employeeId?: string;
  appId?: string;
}

/** A supplied id must be a non-blank string; a blank one must never silently widen the delete. */
function assertUsableId(name: string, value: unknown): void {
  if (value === undefined) return;
  if (typeof value !== 'string' || value.trim() === '') {
    throw new RangeError('deleteDailyOrdersInMonth received a blank ' + name);
  }
}

/**
 * Deletes daily_orders rows of one business month, scoped by employee and/or app.
 * Returns the number of deleted rows.
 *
 * At least one filter is required (an empty filter would wipe every order of the month), and a
 * supplied id may not be blank/null: only an absent (undefined) key means "no filter on that column".
 * The month is validated before any Supabase call (monthBounds throws RangeError).
 */
export async function deleteDailyOrdersInMonth(
  filter: DailyOrdersDeleteFilter,
  month: MonthKey,
  label: string,
): Promise<number> {
  const { employeeId, appId } = filter;
  if (employeeId === undefined && appId === undefined) {
    throw new RangeError('deleteDailyOrdersInMonth requires an employeeId or appId filter');
  }
  assertUsableId('employeeId', employeeId);
  assertUsableId('appId', appId);
  const { from, to } = monthBounds(month);

  let query = supabase.from('daily_orders').delete({ count: 'exact' });
  if (employeeId !== undefined) query = query.eq('employee_id', employeeId);
  if (appId !== undefined) query = query.eq('app_id', appId);

  const { error, count } = await query.gte('date', from).lte('date', to);
  if (error) throw toServiceError(error, label);
  return count || 0;
}
