import { differenceInDays, parseISO } from 'date-fns';
import { useTranslation } from 'react-i18next';
import { useLanguage } from '@app/providers/LanguageContext';
import {
  AlertCircle,
  AlertTriangle,
  AppWindow,
  Banknote,
  CheckCircle2,
  FileClock,
  HandCoins,
  ShoppingBag,
  type LucideIcon,
} from 'lucide-react';

import { formatCurrency, ARABIC_LOCALE } from '@shared/lib/formatters';
import type {
  Advance,
  DailyOrder,
  Employee,
  EmployeeApp,
  SalaryRecord,
} from './employeeProfile.types';
import { groupOrdersByMonth, monthLabel } from './employeeProfile.utils';
import { useTl } from '@app/i18n/literals';

type EmployeeProfileOverviewProps = Readonly<{
  employee: Employee;
  advances: Advance[];
  salaries: SalaryRecord[];
  employeeApps: EmployeeApp[];
  dailyOrders: DailyOrder[];
  loading: boolean;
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

function activeAdvanceRemaining(advances: Advance[]): number {
  return advances
    .filter((advance) => advance.status === 'active')
    .reduce((total, advance) => {
      const paid = (advance.advance_installments ?? [])
        .filter((installment) => installment.status === 'deducted')
        .reduce((sum, installment) => sum + installment.amount, 0);
      return total + Math.max(advance.amount - paid, 0);
    }, 0);
}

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

function SummaryMetric({
  icon: Icon,
  label,
  value,
  detail,
}: Readonly<{
  icon: LucideIcon;
  label: string;
  value: string;
  detail: string;
}>) {
  return (
    <div className="rounded-lg border border-border/60 bg-card p-4 shadow-2xs">
      <div className="flex items-start justify-between gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Icon size={17} aria-hidden />
        </div>
        <p className="text-xl font-bold text-foreground" dir="auto">{value}</p>
      </div>
      <p className="mt-3 text-sm font-semibold text-foreground">{label}</p>
      <p className="mt-1 text-xs text-muted-foreground">{detail}</p>
    </div>
  );
}

export function EmployeeProfileOverview({
  employee,
  advances,
  salaries,
  employeeApps,
  dailyOrders,
  loading,
}: EmployeeProfileOverviewProps) {
  const tl = useTl();
  const { t } = useTranslation();
  const { lang } = useLanguage();
  const formatCount = (value: number) => new Intl.NumberFormat(lang === 'ar' ? ARABIC_LOCALE : 'en-US').format(value);
  const latestOrdersMonth = groupOrdersByMonth(dailyOrders)[0];
  const latestSalary = salaries[0];
  const outstandingAdvances = activeAdvanceRemaining(advances);
  const expiryItems: ExpiryItem[] = [
    { label: t('residency'), date: employee.residency_expiry },
    { label: t('healthInsurance'), date: employee.health_insurance_expiry },
    { label: t('driverLicense'), date: employee.license_expiry },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 xl:grid-cols-4">
        <SummaryMetric
          icon={AppWindow}
          label={t('activeApps')}
          value={loading ? '…' : String(employeeApps.filter((app) => app.status === 'active').length)}
          detail={t('linkedAppsCount', { count: employeeApps.length })}
        />
        <SummaryMetric
          icon={ShoppingBag}
          label={t('latestOrdersMonth')}
          value={loading ? '…' : (latestOrdersMonth ? formatCount(latestOrdersMonth.total) : '0')}
          detail={latestOrdersMonth?.label ?? t('noOrdersRecorded')}
        />
        <SummaryMetric
          icon={HandCoins}
          label={t('outstandingAdvances')}
          value={loading ? '…' : formatCurrency(outstandingAdvances)}
          detail={t('activeAdvancesCount', { count: advances.filter((advance) => advance.status === 'active').length })}
        />
        <SummaryMetric
          icon={Banknote}
          label={tl('آخر راتب صافي')}
          value={(() => {
            if (loading) return '…';
            if (latestSalary) return formatCurrency(latestSalary.net_salary);
            return t('unspecified');
          })()}
          detail={latestSalary ? monthLabel(latestSalary.month_year) : t('noApprovedSalaries')}
        />
      </div>

      <section className="rounded-xl border border-border/80 bg-card shadow-2xs overflow-hidden" aria-labelledby="employee-expiry-heading">
        <div className="flex items-center gap-2.5 border-b border-border/70 bg-muted/30 px-4 py-3.5">
          <FileClock size={19} className="text-primary" aria-hidden />
          <h3 id="employee-expiry-heading" className="font-bold text-base text-foreground">{t('documentStatus')}</h3>
        </div>
        <div className="divide-y divide-border/60">
          {expiryItems.map((item) => {
            const status = expiryStatus(item.date, t);
            const StatusIcon = status.icon;
            return (
              <div key={item.label} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 hover:bg-muted/30 transition-colors">
                <span className="font-bold text-base text-foreground">{item.label}</span>
                <div className="flex items-center gap-3">
                  <span className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs rounded-full border shadow-2xs ${status.badgeClass}`}>
                    {StatusIcon && <StatusIcon size={14} aria-hidden />}
                    {status.label}
                  </span>
                  {item.date ? (
                    <span className="font-mono text-sm font-bold text-foreground bg-muted/60 dark:bg-muted/40 px-2.5 py-1 rounded-md border border-border/60" dir="ltr">
                      {item.date}
                    </span>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

