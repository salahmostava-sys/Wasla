import { isEmployeeExcluded } from '@shared/lib/employeeVisibility';
import type { AppRow, Employee, TierRow } from '@modules/employees/types/tier.types';

function normalizeAppIds(appIds: TierRow['app_ids'] | string | null | undefined): string[] {
  if (Array.isArray(appIds)) return appIds;
  if (!appIds) return [];
  try {
    const parsed: unknown = JSON.parse(appIds);
    return Array.isArray(parsed) && parsed.every((value) => typeof value === 'string') ? parsed : [];
  } catch {
    return [];
  }
}

export function buildTierPageData(
  tierRows: TierRow[],
  employeeRows: Employee[],
  appRows: AppRow[],
) {
  return {
    monitoredEmployees: employeeRows,
    employees: employeeRows.filter((employee) => !isEmployeeExcluded(employee)),
    apps: appRows,
    tiers: tierRows.map((tier) => ({ ...tier, app_ids: normalizeAppIds(tier.app_ids) })),
  };
}

export type TierPageData = ReturnType<typeof buildTierPageData>;
