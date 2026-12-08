import { differenceInDays, parseISO } from 'date-fns';
import { useTranslation } from 'react-i18next';
import { useLanguage } from '@app/providers/LanguageContext';
import type { ReactNode } from 'react';
import { AlertCircle, AlertTriangle, Bike, CheckCircle2, History, type LucideIcon } from 'lucide-react';
import { Button } from '@shared/components/ui/button';

import { formatCurrency, ARABIC_LOCALE } from '@shared/lib/formatters';
import type {
  Advance,
  DailyOrder,
  Employee,
  EmployeeApp,
  ProfileActivity,
  ProfileVehicleAssignment,
  SalaryRecord,
} from './employeeProfile.types';
import { isOpenAssignment, vehicleLabel } from './EmployeeVehicleSection';
import { groupOrdersByMonth, monthLabel } from './employeeProfile.utils';
import { activeAdvanceRemaining } from '@modules/employees/lib/advanceRemaining';
import { actionLabels } from '@modules/settings/lib/activityLog';
import { useTl } from '@app/i18n/literals';

type EmployeeProfileOverviewProps = Readonly<{
  employee: Employee;
  advances: Advance[];
  salaries: SalaryRecord[];
  employeeApps: EmployeeApp[];
  dailyOrders: DailyOrder[];
  loading: boolean;
  vehicleAssignments: ProfileVehicleAssignment[];
  activity: ProfileActivity[];
  activityLoading: boolean;
  /** Switches the profile to one of its tabs (the cards' "view all" links). */
  onOpenTab: (tab: string) => void;
}>;

type ExpiryItem = {
  label: string;
  date: string | null | undefined;
};

type ExpiryStatusInfo = {
  label: string;
  badgeClass: string;
  icon: LucideIcon | null;
};

function expiryStatus(date: string | null | undefined, t: (key: string, options?: Record<string, unknown>) => string): ExpiryStatusInfo {
  if (!date) {
    return {
      label: t('unspecified'),
      badgeClass: 'bg-muted/80 text-muted-foreground border-border/80 font-semibold',
      icon: null,
    };
  }
  const days = differenceInDays(parseISO(date), new Date());
  if (days < 0) {
    return {
      label: t('expiredDaysAgoMasculine', { count: Math.abs(days) }),
      badgeClass: 'bg-destructive/15 text-destructive border-destructive/30 font-bold',
      icon: AlertCircle,
    };
  }
  if (days <= 60) {
    return {
      label: t('remainingDays', { count: days }),
      badgeClass: 'bg-warning/15 text-warning border-warning/30 font-bold',
      icon: AlertTriangle,
    };
  }
  return {
      label: t('valid'),
    badgeClass: 'bg-success/15 text-success border-success/30 font-bold',
    icon: CheckCircle2,
  };
}

/** One overview card: a titled `ds-section` region with an optional "view all" link. */
function OverviewCard({
  id, title, onViewAll, className, children,
}: Readonly<{ id: string; title: string; onViewAll?: () => void; className?: string; children: ReactNode }>) {
  const { t } = useTranslation();
  return (
    <section className={`ds-section flex min-w-0 flex-col p-5 ${className ?? ''}`} aria-labelledby={id}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h3 id={id} className="text-[15px] font-bold text-foreground">{title}</h3>
        {onViewAll && (
          <Button variant="ghost" size="sm" onClick={onViewAll} className="text-primary hover:text-primary">
            {t('profileViewAll')}
          </Button>
        )}
      </div>
      {children}
    </section>
  );
}

const ACTIVITY_KEYS: Record<string, string> = { INSERT: 'activityInsert', UPDATE: 'activityUpdate', DELETE: 'activityDelete' };

export function EmployeeProfileOverview({
  employee,
  advances,
  salaries,
  dailyOrders,
  loading,
  vehicleAssignments,
  activity,
  activityLoading,
  onOpenTab,
}: EmployeeProfileOverviewProps) {
  const tl = useTl();
  const { t, i18n } = useTranslation();
  const { lang } = useLanguage();
  // Database triggers log INSERT/UPDATE/DELETE; the app logs its own actions (employees.update, …),
  // which the settings activity log already names in both languages.
  const activityLabel = (action: string) => {
    if (ACTIVITY_KEYS[action]) return t(ACTIVITY_KEYS[action]);
    const shared = actionLabels[action];
    if (!shared) return action;
    return i18n.language.startsWith('en') ? shared.en : shared.ar;
  };
  const formatCount = (value: number) => new Intl.NumberFormat(lang === 'ar' ? ARABIC_LOCALE : 'en-US').format(value);
  const [latestMonth, previousMonth] = groupOrdersByMonth(dailyOrders);
  const latestSalary = salaries[0];
  const outstandingAdvances = activeAdvanceRemaining(advances);
  const activeAdvances = advances.filter((advance) => advance.status === 'active').length;
  const openAssignment = vehicleAssignments.find(isOpenAssignment);
  const expiryItems: ExpiryItem[] = [
    { label: t('residency'), date: employee.residency_expiry },
    { label: t('healthInsurance'), date: employee.health_insurance_expiry },
    { label: t('driverLicense'), date: employee.license_expiry },
  ];
  const placeholder = '…';

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <OverviewCard id="overview-performance" title={t('monthPerformance')} onViewAll={() => onOpenTab('performance')} className="lg:col-span-2">
        {latestMonth ? (
          <div className="flex flex-1 flex-col gap-4">
            <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
              <div>
                <p className="kpi-value text-[2.375rem] leading-none text-foreground">{loading ? placeholder : formatCount(latestMonth.total)}</p>
                <p className="mt-1.5 text-xs text-muted-foreground">{latestMonth.label}</p>
              </div>
              {previousMonth && (
                <div>
                  <p className="font-numeric text-xl font-bold text-muted-foreground">{formatCount(previousMonth.total)}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{t('previousMonth')}</p>
                </div>
              )}
            </div>
            {/* A breakdown only says something when the rider works more than one app. */}
            {latestMonth.byApp.length > 1 && <ul className="space-y-2.5">
              {latestMonth.byApp.map((app) => (
                <li key={app.appName} className="flex items-center gap-3 text-sm">
                  <span className="w-28 shrink-0 truncate text-muted-foreground">{app.appName}</span>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                    <span
                      className="block h-full rounded-full bg-primary"
                      style={{ width: `${latestMonth.total ? Math.round((app.count / latestMonth.total) * 100) : 0}%`, backgroundColor: app.color ?? undefined }}
                    />
                  </span>
                  <span className="w-12 shrink-0 text-end font-numeric font-semibold text-foreground">{formatCount(app.count)}</span>
                </li>
              ))}
            </ul>}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{loading ? placeholder : t('noOrdersRecorded')}</p>
        )}
      </OverviewCard>

      <OverviewCard id="overview-documents" title={t('documentStatus')} onViewAll={() => onOpenTab('docs')}>
        <ul className="divide-y divide-border">
          {expiryItems.map((item) => {
            const status = expiryStatus(item.date, t);
            const StatusIcon = status.icon;
            return (
              <li key={item.label} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground">{item.label}</p>
                  {item.date && <p className="font-numeric text-xs text-muted-foreground" dir="ltr">{item.date}</p>}
                </div>
                <span className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs ${status.badgeClass}`}>
                  {StatusIcon && <StatusIcon size={13} aria-hidden />}
                  {status.label}
                </span>
              </li>
            );
          })}
        </ul>
      </OverviewCard>

      <OverviewCard id="overview-dues" title={t('monthDues')} onViewAll={() => onOpenTab('dues')}>
        <dl className="space-y-4">
          <div>
            <dt className="text-[13px] text-muted-foreground">{tl('آخر راتب صافي')}</dt>
            <dd className="kpi-value mt-1 text-[1.75rem] text-foreground">
              {(() => {
                if (loading) return placeholder;
                if (latestSalary) return formatCurrency(latestSalary.net_salary, t('currencySar'));
                return t('unspecified');
              })()}
            </dd>
            <dd className="text-xs text-muted-foreground">{latestSalary ? monthLabel(latestSalary.month_year) : t('noApprovedSalaries')}</dd>
          </div>
          <div className="rounded-xl bg-[var(--ds-tile-warning)] px-4 py-3">
            <dt className="text-[13px] text-muted-foreground">{t('outstandingAdvances')}</dt>
            <dd className="font-numeric text-lg font-bold text-foreground">{loading ? placeholder : formatCurrency(outstandingAdvances, t('currencySar'))}</dd>
            <dd className="text-xs text-muted-foreground">{t('activeAdvancesCount', { count: activeAdvances })}</dd>
          </div>
        </dl>
      </OverviewCard>

      <OverviewCard id="overview-vehicle" title={t('vehicleAndCustody')} onViewAll={() => onOpenTab('vehicle')}>
        {openAssignment ? (
          <div className="flex items-center gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-[var(--ds-tile-primary)] text-primary" aria-hidden>
              <Bike size={20} />
            </span>
            <div className="min-w-0">
              <p className="font-semibold text-foreground" dir="auto">{vehicleLabel(openAssignment)}</p>
              <p className="text-xs text-muted-foreground">{t('vehicleSince', { date: openAssignment.start_date })}</p>
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{t('noVehicleAssigned')}</p>
        )}
      </OverviewCard>

      <OverviewCard id="overview-activity" title={t('latestActivity')}>
        {(() => {
          if (activityLoading) return <p className="text-sm text-muted-foreground">{placeholder}</p>;
          if (activity.length === 0) return <p className="text-sm text-muted-foreground">{t('noRecentActivity')}</p>;
          return (
            <ul className="space-y-3">
              {activity.map((entry) => (
                <li key={entry.id} className="flex items-center gap-3">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground" aria-hidden>
                    <History size={14} />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm text-foreground">
                    {activityLabel(entry.action)}
                  </span>
                  <span className="shrink-0 font-numeric text-xs text-muted-foreground" dir="ltr">{entry.created_at.slice(0, 10)}</span>
                </li>
              ))}
            </ul>
          );
        })()}
      </OverviewCard>
    </div>
  );
}
