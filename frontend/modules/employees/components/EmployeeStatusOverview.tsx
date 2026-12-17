import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { Employee } from '@modules/employees/types/employee.types';
import { isAdministrativeJobTitle, isExcludedSponsorshipStatus, isRiderJobTitle } from '@shared/lib/employeeVisibility';
import { todayISO } from '@shared/lib/formatters';
import { SummaryMetricCard } from '@shared/components/SummaryMetricCard';
import { FilterChips } from '@shared/components/ui/filter-chips';

type EmployeeStatusOverviewProps = Readonly<{
  /** Rows the table shows by default (departed employees without orders this month are hidden). */
  employees: Employee[];
  /** Every listable employee, so the inactive/ended counts match what their filters show. */
  allEmployees: Employee[];
  /** The table's `status` column filter; `all` when none is set. */
  statusFilter: string;
  onStatusChange: (status: string) => void;
}>;

type EmployeeCounts = { riders: number; admins: number; expired: number; valid: number; inactive: number; ended: number };

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/u;

/**
 * A real, zero-padded calendar date: the string comparison against today misorders
 * «2026-6-5», and the UTC round trip rejects «2026-02-31». (date-fns isMatch pulled
 * its whole parser into the employees chunk.)
 */
function isIsoCalendarDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function residencyState(expiry: string | null | undefined, today: string): 'expired' | 'valid' | null {
  if (!expiry || !isIsoCalendarDate(expiry)) return null;
  return expiry < today ? 'expired' : 'valid';
}

function roleOf(jobTitle: string | null | undefined): 'riders' | 'admins' | null {
  if (isRiderJobTitle(jobTitle)) return 'riders';
  return isAdministrativeJobTitle(jobTitle) ? 'admins' : null;
}

function statusKey(status: string | null | undefined): 'inactive' | 'ended' | null {
  if (status === 'inactive' || status === 'ended') return status;
  return null;
}

/** Ended staff and excluded sponsorships stay in the status chips but not in the staff tiles. */
function countsAsStaff(employee: Employee): boolean {
  return employee.status !== 'ended' && !isExcludedSponsorshipStatus(employee.sponsorship_status);
}

function countEmployees(rows: Employee[], today: string) {
  const counts: EmployeeCounts = { riders: 0, admins: 0, expired: 0, valid: 0, inactive: 0, ended: 0 };
  const tally = (key: keyof EmployeeCounts | null) => { if (key) counts[key]++; };
  for (const employee of rows) {
    // The status chips still include departed staff so their records remain reachable.
    tally(statusKey(employee.status));
    if (!countsAsStaff(employee)) continue;
    tally(roleOf(employee.job_title));
    tally(residencyState(employee.residency_expiry, today));
  }
  return counts;
}

export function EmployeeStatusOverview({ employees, allEmployees, statusFilter, onStatusChange }: EmployeeStatusOverviewProps) {
  const { t } = useTranslation();
  const today = todayISO();
  const activeCount = useMemo(() => employees.filter(employee => employee.status === 'active').length, [employees]);
  const allStats = useMemo(() => countEmployees(allEmployees, today), [allEmployees, today]);

  const chips = [
    // Not every employee: departed staff and anyone hidden by the monthly rule sit under their own chips.
    { value: 'all', label: t('employeesVisibleThisMonth'), count: employees.length },
    { value: 'active', label: t('active'), count: activeCount },
    { value: 'inactive', label: t('inactive'), count: allStats.inactive },
    { value: 'ended', label: t('ended'), count: allStats.ended },
  ];

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <SummaryMetricCard label={t('employeeSummaryRiders')} value={allStats.riders} tone="primary" />
        <SummaryMetricCard label={t('employeeSummaryAdmins')} value={allStats.admins} tone="neutral" />
        <SummaryMetricCard label={t('employeeSummaryExpired')} value={allStats.expired} tone="destructive" />
        <SummaryMetricCard label={t('employeeSummaryValid')} value={allStats.valid} tone="success" />
      </div>
      <FilterChips items={chips} value={statusFilter} onChange={onStatusChange} label={t('filterByStatus')} />
    </div>
  );
}
