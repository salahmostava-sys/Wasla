import { tl } from '@app/i18n/literals';
import type { EmployeeApp } from './employeeProfile.types';
import { useTranslation } from 'react-i18next';
import { TableStatusPanel } from '@shared/components/ui/table-status-panel';

interface EmployeeAppsSectionProps {
  employeeApps: EmployeeApp[];
  loading: boolean;
}

export function EmployeeAppsSection({ employeeApps, loading }: Readonly<EmployeeAppsSectionProps>) {
  const { t } = useTranslation();
  return (
    <section
      className="rounded-2xl border border-border/50 bg-card p-4 shadow-sm sm:p-6"
      aria-labelledby="employee-apps-heading"
    >
      <h3 id="employee-apps-heading" className="mb-5 font-semibold text-foreground">
        {t('linkedApplications')}
      </h3>
      {loading && <p className="text-sm text-muted-foreground" role="status">{t('loading')}</p>}
      {!loading && employeeApps.length === 0 && (
        <TableStatusPanel status="empty" title={t('noLinkedApplications')} description={tl('اربط المندوب بمنصة من صفحة المنصات ليظهر هنا.')} className="min-h-0 py-6" />
      )}
      {!loading && employeeApps.length > 0 && (
        <ul className="space-y-2">
          {employeeApps.map((employeeApp) => (
            <li
              key={employeeApp.id}
              className="flex items-center justify-between gap-3 rounded-lg bg-muted/30 p-3 sm:p-4"
            >
              <div className="flex min-w-0 items-center gap-3">
                <div
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-sm font-bold text-primary"
                  aria-hidden
                >
                  {(employeeApp.apps?.name || '?').charAt(0)}
                </div>
                <div className="min-w-0">
                  <p className="truncate font-medium text-foreground">
                    {employeeApp.apps?.name || employeeApp.app_id}
                  </p>
                  {employeeApp.username && (
                    <p className="truncate font-mono text-xs text-muted-foreground" dir="ltr">
                      {employeeApp.username}
                    </p>
                  )}
                </div>
              </div>
              <span className={employeeApp.status === 'active' ? 'badge-success' : 'badge-warning'}>
                {employeeApp.status === 'active' ? t('active') : t('suspended')}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
