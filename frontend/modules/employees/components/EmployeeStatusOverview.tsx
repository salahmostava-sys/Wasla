import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { Employee } from '@modules/employees/types/employee.types';
import { buildEmployeeKpiStats } from '@modules/employees/lib/employeeKpiViewModel';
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

/**
 * The summary strip above the employees table: four tinted tiles (active, suspended,
 * residency expiring within 30 days, residency expired) and a row of counted status
 * chips that drive the table's existing `status` filter.
 */
export function EmployeeStatusOverview({ employees, allEmployees, statusFilter, onStatusChange }: EmployeeStatusOverviewProps) {
  const { t } = useTranslation();
  const stats = useMemo(() => buildEmployeeKpiStats(employees), [employees]);
  const allStats = useMemo(() => buildEmployeeKpiStats(allEmployees), [allEmployees]);

  const chips = [
    // Not every employee: departed staff and anyone hidden by the monthly rule sit under their own chips.
    { value: 'all', label: t('employeesVisibleThisMonth'), count: employees.length },
    { value: 'active', label: t('active'), count: stats.active },
    { value: 'inactive', label: t('inactive'), count: allStats.inactive },
    { value: 'ended', label: t('ended'), count: allStats.ended },
  ];

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <SummaryMetricCard label={t('active')} value={stats.active} tone="success" />
        <SummaryMetricCard label={t('inactive')} value={allStats.inactive} tone="neutral" />
        <SummaryMetricCard label={t('residencyExpiresIn30')} value={stats.residencyExpiring30} tone="warning" />
        <SummaryMetricCard label={t('expiredResidency')} value={stats.residencyExpired} tone="destructive" />
      </div>
      <FilterChips items={chips} value={statusFilter} onChange={onStatusChange} label={t('filterByStatus')} />
    </div>
  );
}
