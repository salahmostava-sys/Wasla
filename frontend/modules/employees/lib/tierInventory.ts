import { STATUS_DELIVERED, type Employee, type TierRow } from '@modules/employees/types/tier.types';

type TierInventoryRow = Pick<TierRow, 'sim_number' | 'employee_id' | 'delivery_status'>;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function countUnassignedOrUnusedTierNumbers(rows: TierInventoryRow[]): number {
  return rows.filter((row) =>
    Boolean(row.sim_number?.trim()) && (!row.employee_id || row.delivery_status !== STATUS_DELIVERED)
  ).length;
}

/** Returns tier IDs still marked delivered to riders with `absconded` sponsorship status. */
export function findAbscondedDeliveredTierIds(
  rows: readonly Pick<TierRow, 'id' | 'employee_id' | 'delivery_status'>[],
  employees: readonly Pick<Employee, 'id' | 'sponsorship_status'>[],
): Set<string> {
  const abscondedIds = new Set(
    employees
      .filter((employee) => employee.sponsorship_status === 'absconded')
      .map((employee) => employee.id),
  );
  const tierIds = new Set<string>();
  for (const row of rows) {
    if (row.delivery_status === STATUS_DELIVERED && abscondedIds.has(row.employee_id)) {
      tierIds.add(row.id);
    }
  }
  return tierIds;
}

export interface NextRenewalSummary {
  date: string;
  count: number;
}

/**
 * Finds the earliest upcoming renewal date (falling back to the most recent recorded
 * date when all dates are in the past) along with how many lines renew on that day.
 */
function countRenewalDates(rows: readonly Pick<TierRow, 'renewal_date'>[]): Map<string, number> {
  const countsByDate = new Map<string, number>();
  for (const row of rows) {
    const date = row.renewal_date?.trim();
    if (!date || !ISO_DATE_RE.test(date)) continue;
    countsByDate.set(date, (countsByDate.get(date) ?? 0) + 1);
  }
  return countsByDate;
}

export function findNextRenewalSummary(
  rows: readonly Pick<TierRow, 'renewal_date'>[],
  todayIso: string,
): NextRenewalSummary | null {
  const countsByDate = countRenewalDates(rows);
  if (countsByDate.size === 0) return null;

  const sortedDates = [...countsByDate.keys()].sort((a, b) => a.localeCompare(b));
  const nextDate = sortedDates.find((date) => date >= todayIso) ?? sortedDates[sortedDates.length - 1];
  return { date: nextDate, count: countsByDate.get(nextDate) ?? 0 };
}
