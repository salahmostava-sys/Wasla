import type { EmployeeApp } from './employeeProfile.types';

interface EmployeeAppsSectionProps {
  employeeApps: EmployeeApp[];
  loading: boolean;
}

export function EmployeeAppsSection({ employeeApps, loading }: Readonly<EmployeeAppsSectionProps>) {
  return (
    <section
      className="rounded-2xl border border-border/50 bg-card p-4 shadow-sm sm:p-6"
      aria-labelledby="employee-apps-heading"
    >
      <h3 id="employee-apps-heading" className="mb-5 font-semibold text-foreground">
        التطبيقات المرتبطة
      </h3>
      {loading && <p className="text-sm text-muted-foreground" role="status">جارٍ التحميل...</p>}
      {!loading && employeeApps.length === 0 && (
        <p className="text-sm text-muted-foreground">لا توجد تطبيقات مرتبطة</p>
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
                {employeeApp.status === 'active' ? 'نشط' : 'موقوف'}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
