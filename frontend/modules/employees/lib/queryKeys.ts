import type { QueryClient } from '@tanstack/react-query';

/** Exact query-key roots whose projections depend on imported employee data. */
export const EMPLOYEE_IMPORT_AFFECTED_QUERY_ROOTS = [
  'employees',
  'employee',
  'employee-profile',
  'employee-performance',
  'employee-tiers',
  'active-apps',
  'employee-apps',
  'apps',
  'orders',
  'monthTargets',
  'attendance',
  'advances',
  'salaries',
  'fuel',
  'vehicles',
  'vehicle_report',
  'alerts',
  'dashboard',
  'performance-dashboard',
  'rider-predictions',
  'leaves',
  'finance',
  'wallet',
  'violations',
  'treasury_balances',
  'treasury_transactions',
  'treasury_accounts',
  'treasury_categories',
  'treasury_apps',
  'shifts',
  'residency-fines',
] as const;

/**
 * Marks every affected root stale. `invalidateQueries` already refetches the active
 * queries among them (its default `refetchType: 'active'`) and resolves once they have
 * finished, so a second `refetchQueries` pass only fetched the same queries again.
 */
export async function refreshQueriesAfterEmployeeImport(queryClient: QueryClient) {
  await Promise.all(
    EMPLOYEE_IMPORT_AFFECTED_QUERY_ROOTS.map((root) =>
      queryClient.invalidateQueries({ queryKey: [root] }),
    ),
  );
}
