import { useQuery } from '@tanstack/react-query';
import { CalendarDays, ChevronDown, TriangleAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { employeeProfileService, type WorkDay } from '@services/employeeProfileService';
import { authQueryUserId, useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { todayISO } from '@shared/lib/formatters';
import { Button } from '@shared/components/ui/button';
import type { Employee } from './employeeProfile.types';
import { monthLabel } from './employeeProfile.utils';

function MonthlyWorkDays({ days }: Readonly<{ days: WorkDay[] }>) {
  const { t } = useTranslation();
  const months = new Map<string, WorkDay[]>();
  for (const day of days) {
    const month = day.date.slice(0, 7);
    const rows = months.get(month) ?? [];
    rows.push(day);
    months.set(month, rows);
  }
  return (
    <details className="group flex-1 min-w-0">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-3 rounded-lg p-3 hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-primary">
        <CalendarDays className="text-primary" size={21} aria-hidden />
        <span className="grid gap-1">
          <span className="text-xs text-muted-foreground">{t('profileLastWorked')}</span>
          <time dir="ltr" className="font-bold tabular-nums" dateTime={days[0].date}>{days[0].date}</time>
        </span>
        <span className="ms-auto text-sm font-semibold text-primary">{t('profileWorkHistory')}</span>
        <ChevronDown size={16} aria-hidden className="transition-transform group-open:rotate-180" />
      </summary>
      <div className="max-h-96 overflow-y-auto px-3">
        {Array.from(months, ([month, rows], index) => (
          <details key={month} open={index === 0} className="border-t border-border py-2">
            <summary className="cursor-pointer rounded py-2 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-primary">
              {monthLabel(month)}
              <span className="ms-3 text-xs text-muted-foreground">{t('profileWorkCount')} · {rows.length}</span>
            </summary>
            <ul className="divide-y divide-border/50">
              {rows.map(day => (
                <li key={day.date} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <time dateTime={day.date} dir="ltr" className="tabular-nums">{day.date}</time>
                  <span className="text-xs text-muted-foreground">{day.sources.map(source => t(source)).join(' · ')}</span>
                </li>
              ))}
            </ul>
          </details>
        ))}
      </div>
    </details>
  );
}

export function EmployeeWorkHistory({ employee }: Readonly<{ employee: Employee }>) {
  const { t } = useTranslation();
  const { enabled, userId } = useAuthQueryGate();
  const today = todayISO();
  const history = useQuery({
    queryKey: ['employee-work-history', authQueryUserId(userId), employee.id, today],
    queryFn: () => employeeProfileService.getWorkHistory(employee.id, today),
    enabled,
  });
  const days = history.data?.days ?? [];
  const incomplete = history.isError || Boolean(history.data?.missing.length);
  return (
    <section className="ds-section space-y-2 p-2" aria-label={t('profileWorkHistory')}>
      {employee.sponsorship_status === 'absconded' && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm font-bold text-destructive">
          <TriangleAlert size={18} aria-hidden />
          {t('profileReportDate')}
          <span dir="auto" className="ms-auto tabular-nums">{employee.probation_end_date || t('profileMissingDate')}</span>
        </div>
      )}
      {incomplete && (
        <div role="alert" className="flex items-center justify-between gap-2 px-3 text-sm">
          {t(days.length ? 'profileWorkPartial' : 'profileWorkFailed')}
          <Button type="button" variant="outline" size="sm" disabled={history.isFetching} onClick={() => void history.refetch()}>
            {t('retry')}
          </Button>
        </div>
      )}
      {days.length > 0 && <MonthlyWorkDays days={days} />}
      {!days.length && !incomplete && (
        <p className="p-3 text-sm text-muted-foreground">{t(history.isPending ? 'loading' : 'profileNoWork')}</p>
      )}
    </section>
  );
}
