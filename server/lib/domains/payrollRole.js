/**
 * Shared payroll-role check.
 *
 * Mirrors the "admin/finance only" gate salary.js's salaryEngineHandler already
 * applies to the salary-calculation RPCs. Factored out so every payroll-adjacent
 * surface — the salary engine and, now, Telegram salary-slip delivery — enforces
 * the identical rule from one place rather than each re-deriving it.
 */
export async function callerHasPayrollRole(callerClient, userId) {
  const { data: roleRows, error } = await callerClient
    .from('user_roles')
    .select('role')
    .eq('user_id', userId);
  if (error) throw new Error(error.message);
  const roles = new Set((roleRows ?? []).map((row) => row.role));
  return roles.has('admin') || roles.has('finance');
}
