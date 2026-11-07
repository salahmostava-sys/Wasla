import { Check, X } from 'lucide-react';
import { format } from 'date-fns';
import { ar, enUS } from 'date-fns/locale';
import type { AppData, AppEmployee } from '@modules/apps/types';
import { parseMonthKey } from '@shared/lib/businessMonth';
import { useTranslation } from 'react-i18next';
import { useLanguage } from '@app/providers/LanguageContext';
import { Button } from '@shared/components/ui/button';
import { TableScrollRegion } from '@shared/components/ui/table-scroll-region';
import { SkeletonTableRows } from '@shared/components/ui/skeleton';

/** Columns rendered by `AppEmployeeTable` — the loading rows must match them. */
const EMPLOYEE_TABLE_COLUMNS = 8;

interface AppEmployeesPanelProps {
  app: AppData;
  monthYear: string;
  employees: AppEmployee[];
  loading: boolean;
  onClose: () => void;
}

const STATUS_CLASSES: Record<string, string> = {
  active: 'badge-success',
  inactive: 'badge-warning',
};
const getStatusClass = (status: string) => STATUS_CLASSES[status] ?? 'badge-urgent';

/** First day of `YYYY-MM` as a local date; `new Date('YYYY-MM-01')` is read as UTC and slips a month back west of UTC. */
const monthStartDate = (monthYear: string) => {
  const { year, month } = parseMonthKey(monthYear);
  return new Date(year, month - 1, 1);
};

export const AppEmployeesPanel = ({
  app,
  monthYear,
  employees,
  loading,
  onClose,
}: Readonly<AppEmployeesPanelProps>) => {
  const { t } = useTranslation();
  const { lang } = useLanguage();
  const locale = lang === 'ar' ? ar : enUS;

  return (
    <div className="mt-8 space-y-4">
      <div className="flex items-center justify-between rounded-xl border border-border bg-muted/30 p-4">
        <div className="flex items-center gap-3">
          <div
            className="flex h-8 w-8 items-center justify-center rounded-lg font-bold text-white shadow-sm"
            style={{ backgroundColor: app.brand_color }}
          >
            {app.name.charAt(0)}
          </div>
          <div>
            <h3 className="font-bold text-foreground">
              {t('platformPerformanceDetails', { name: app.name })}
            </h3>
            <p className="text-xs text-muted-foreground">
              {t('forMonth', {
                month: format(monthStartDate(monthYear), 'MMMM yyyy', { locale }),
              })}
            </p>
          </div>
        </div>
        <Button
          variant="ghost"
          aria-label={t('close')}
          onClick={onClose}
          className="text-muted-foreground hover:text-foreground"
          type="button"
        >
          <X size={20} aria-hidden />
        </Button>
      </div>

      <div className="ta-table-wrap">
        {/* Pending: the real table header over shimmer rows (DESIGN.md §4), never a spinner or the empty state. */}
        {loading && <AppEmployeeTable app={app} employees={[]} loading />}
        {!loading && employees.length === 0 && (
          <div className="rounded-xl border border-dashed border-border bg-muted/10 py-12 text-center text-muted-foreground">
            {t('noPlatformOrdersThisMonth')}
          </div>
        )}
        {!loading && employees.length > 0 && <AppEmployeeTable app={app} employees={employees} />}
      </div>
    </div>
  );
};

function formatTargetShare(value: number | null) {
  return value == null ? '—' : Math.round(value).toLocaleString('en-US');
}

function EmployeeTargetStatus({ employee }: Readonly<{ employee: AppEmployee }>) {
  const { t } = useTranslation();

  if (employee.onTrack === null) {
    return <span className="text-xs text-muted-foreground">{t('noTarget')}</span>;
  }
  if (employee.onTrack) {
    return (
      <div className="inline-flex items-center gap-1 rounded-full bg-success/10 px-2 py-0.5 text-xs font-bold text-success">
        <Check size={10} aria-hidden /> {t('onTrackTarget')}
      </div>
    );
  }
  return (
    <div className="inline-flex items-center gap-1 rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-bold text-destructive">
      <X size={10} aria-hidden /> {t('belowTarget')}
    </div>
  );
}

function AppEmployeeRow({
  employee,
  brandColor,
}: Readonly<{ employee: AppEmployee; brandColor: string }>) {
  const { t } = useTranslation();
  const getStatusLabel = (status: string) => {
    if (status === 'active') return t('active');
    if (status === 'inactive') return t('inactive');
    return t('ended');
  };
  const statusLabel = getStatusLabel(employee.status);
  const statusClass = getStatusClass(employee.status);
  return (
    <tr className="ta-tr group">
      <td className="ta-td !text-start">
        <div>
          <p className="font-bold text-foreground">{employee.name}</p>
          {employee.job_title && (
            <p className="text-xs text-muted-foreground">{employee.job_title}</p>
          )}
        </div>
      </td>
      <td className="ta-td">
        <span className="text-xs font-mono text-muted-foreground" dir="ltr">
          {employee.national_id || '—'}
        </span>
      </td>
      <td className="ta-td">
        <span className="text-xs font-mono text-muted-foreground" dir="ltr">
          {employee.phone || '—'}
        </span>
      </td>
      <td className="ta-td">
        <span className={`${statusClass} text-xs`}>{statusLabel}</span>
      </td>
      <td className="ta-td font-semibold" style={{ color: brandColor }}>
        {employee.monthOrders.toLocaleString('en-US')}
      </td>
      <td className="ta-td tabular-nums text-muted-foreground">
        {formatTargetShare(employee.targetShare)}
      </td>
      <td className="ta-td font-semibold tabular-nums">
        {employee.projectedMonthEnd == null
          ? '—'
          : employee.projectedMonthEnd.toLocaleString('en-US')}
      </td>
      <td className="ta-td">
        <EmployeeTargetStatus employee={employee} />
      </td>
    </tr>
  );
}

function AppEmployeeTable({
  app,
  employees,
  loading = false,
}: Readonly<Pick<AppEmployeesPanelProps, 'app' | 'employees'> & { loading?: boolean }>) {
  const { t } = useTranslation();
  function renderEmployeeTableHeader() {
    return (
      <thead className="ta-thead">
        <tr>
          <th className="ta-th !text-start">{t('walletRider')}</th>
          <th className="ta-th">{t('nationalId')}</th>
          <th className="ta-th">{t('phone')}</th>
          <th className="ta-th">{t('workStatus')}</th>
          <th className="ta-th">{t('completedOrders')}</th>
          <th className="ta-th">{t('targetShare')}</th>
          <th className="ta-th">{t('projection')}</th>
          <th className="table-col-compact ta-th">{t('status')}</th>
        </tr>
      </thead>
    );
  }

  return (
    <TableScrollRegion ariaLabel={t('platformPerformanceDetails', { name: app.name })}>
      <table className="data-table w-full" aria-busy={loading}>
        {loading && <caption className="sr-only">{t('loadingRiderNumbers')}</caption>}
        {renderEmployeeTableHeader()}
        <tbody>
          {loading ? (
            <SkeletonTableRows columns={EMPLOYEE_TABLE_COLUMNS} />
          ) : (
            employees.map((employee) => (
              <AppEmployeeRow key={employee.id} employee={employee} brandColor={app.brand_color} />
            ))
          )}
        </tbody>
      </table>
    </TableScrollRegion>
  );
}
