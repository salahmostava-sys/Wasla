import type { QueryClient } from '@tanstack/react-query';
import { salaryQueryKeys } from './queryKeys';

/** A payroll input for `month` (YYYY-MM) changed: context and preview refetch; preparation/full-data follow via their updatedAt keys. */
export async function payrollMonthChanged(queryClient: QueryClient, uid: string, month: string): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: salaryQueryKeys.context(uid, month) }),
    queryClient.invalidateQueries({ queryKey: salaryQueryKeys.preview(uid, month) }),
  ]);
}

/** A payroll input that can affect any month changed (advances, fines, schemes, employee status). */
export async function payrollChangedForAllMonths(queryClient: QueryClient, uid: string): Promise<void> {
  await queryClient.invalidateQueries({ queryKey: salaryQueryKeys.all(uid) });
}
