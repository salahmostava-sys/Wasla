import {
  Bell, CalendarClock, CalendarX, Car, CheckCircle, ClipboardList, Clock, ExternalLink, HeartPulse,
  Hourglass, IdCard, Plane, ShieldCheck, Smartphone, TriangleAlert, UserRoundCog,
  type LucideIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Button } from '@shared/components/ui/button';
import type { Alert } from '@shared/lib/alertsBuilder';
import {
  canOpenAlertEntity, formatAlertCost, formatAlertDate, getAlertCost, getAlertDueLabel,
  getAlertTypeLabel, getRenewalDurationLabel, getSeverityLabel, getWorkflowLabel, getWorkflowStatus,
} from '../lib/alertsViewModel';

const severityStyles: Record<string, string> = { urgent: 'badge-urgent', warning: 'badge-warning', info: 'badge-info' };
const typeIcons: Record<string, LucideIcon> = {
  residency: IdCard, insurance: ShieldCheck, authorization: ClipboardList, probation: Hourglass,
  health_insurance: HeartPulse, driving_license: IdCard, platform_account: Smartphone,
  employee_absconded: TriangleAlert, vehicle_rental: Car,
  leave_return_due: CalendarClock, leave_return_overdue: CalendarX, exit_reentry_visa: Plane,
};

export function AlertTypeIcon({ type, size = 18 }: Readonly<{ type: string; size?: number }>) {
  const TypeIcon = typeIcons[type] || Bell;
  return <TypeIcon size={size} />;
}
const workflowStyles = {
  open: 'bg-muted text-foreground', in_progress: 'bg-info/15 text-foreground',
  snoozed: 'bg-warning/15 text-foreground', resolved: 'bg-success/15 text-foreground',
} as const;

function severityBorderClass(severity: string): string {
  if (severity === 'urgent') return 'border-destructive/30';
  if (severity === 'warning') return 'border-warning/30';
  return 'border-border/50';
}

function severityBgClass(severity: string): string {
  if (severity === 'urgent') return 'bg-destructive/10';
  if (severity === 'warning') return 'bg-warning/10';
  return 'bg-info/10';
}

function getAlertEntityHref(alert: Alert): string | null {
  if (!alert.entityId) return null;
  if (alert.entityType === 'employee') return `/employees?employee=${encodeURIComponent(alert.entityId)}`;
  if (alert.entityType === 'vehicle') return '/motorcycles';
  return null;
}

function getAlertTextClass(alert: Alert): string {
  if (alert.type === 'residency' && alert.daysLeft < 0) return 'text-[var(--ds-error)]';
  return 'text-foreground';
}

export function AlertCard({ alert, canEdit, onManage, onDefer, onResolve }: Readonly<{
  alert: Alert;
  canEdit: boolean;
  onManage: (alert: Alert) => void;
  onDefer: (alert: Alert) => void;
  onResolve: (alert: Alert) => void;
}>) {
  const { t } = useTranslation();
  const workflowStatus = getWorkflowStatus(alert);
  const alertCost = getAlertCost(alert);
  const renewalDuration = getRenewalDurationLabel(alert.renewalDurationUnit, alert.renewalDurationCount);
  const entityHref = getAlertEntityHref(alert);
  const alertTextClass = getAlertTextClass(alert);
  return (
    <article className={`min-w-0 bg-card rounded-lg border shadow-card p-4 transition-shadow hover:shadow-card-hover ${severityBorderClass(alert.severity)}`}>
      <div className="flex items-start gap-3">
        <div className={`w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 ${severityBgClass(alert.severity)}`} aria-hidden="true"><AlertTypeIcon type={alert.type} /></div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-muted-foreground">{getAlertTypeLabel(alert.type)}</span>
            <span className={severityStyles[alert.severity]}>{getSeverityLabel(alert.severity)}</span>
            <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${workflowStyles[workflowStatus]}`}>{getWorkflowLabel(workflowStatus)}</span>
          </div>
          <h2 className={`mt-1 break-words text-base font-bold ${alertTextClass}`}>{alert.entityName}</h2>
          {alert.description ? <p className={`mt-1 break-words text-sm ${alertTextClass}`}>{alert.description}</p> : null}
        </div>
      </div>
      <div className="mt-4 flex flex-col gap-3 border-t border-border/50 pt-3 xl:flex-row xl:items-center xl:gap-4">
        <dl className="grid min-w-0 flex-1 grid-cols-1 gap-x-4 gap-y-3 text-xs sm:grid-cols-2 md:grid-cols-3 xl:grid-flow-col xl:auto-cols-fr xl:grid-cols-none [&>div]:min-w-0 [&_dd]:break-words">
          <div><dt className="text-muted-foreground">{t('alertColDueDate')}</dt><dd className={`mt-0.5 font-semibold tabular-nums ${alertTextClass}`}>{formatAlertDate(alert.dueDate)}</dd></div>
          <div><dt className="text-muted-foreground">{t('alertCardTiming')}</dt><dd className={`mt-0.5 font-bold tabular-nums ${alertTextClass}`}>{getAlertDueLabel(alert.daysLeft)}</dd></div>
          {alert.commercialRecordName ? <div><dt className="text-muted-foreground">{t('alertCommercialRecordLabel')}</dt><dd className="mt-0.5 font-semibold text-foreground">{alert.commercialRecordName}</dd></div> : null}
          {renewalDuration ? <div><dt className="text-muted-foreground">{t('alertCardRenewalDuration')}</dt><dd className="mt-0.5 font-semibold text-foreground">{renewalDuration}</dd></div> : null}
          {alertCost !== null ? <div><dt className="text-muted-foreground">{t('alertColEstimatedCost')}</dt><dd className="mt-0.5 font-bold tabular-nums text-foreground">{formatAlertCost(alertCost)}</dd></div> : null}
          {alert.type === 'residency' && alertCost === null ? <div><dt className="text-muted-foreground">{t('alertColEstimatedCost')}</dt><dd className="mt-0.5 font-bold text-foreground">{t('alertCardCostUnset')}</dd></div> : null}
          <div><dt className="text-muted-foreground">{t('assignee')}</dt><dd className="mt-0.5 font-semibold text-foreground">{alert.assignedName || t('unassigned')}</dd></div>
          {alert.snoozedUntil ? <div><dt className="text-muted-foreground">{t('alertCardSnoozedUntil')}</dt><dd className="mt-0.5 font-semibold tabular-nums text-foreground">{formatAlertDate(alert.snoozedUntil)}</dd></div> : null}
        </dl>
        {/* h-11 على الجوال = حد الـ 44px الذي يعرّفه المشروع في .touch-target؛ صف من أربعة أزرار بـ h-8 كان أصغر منه. */}
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-border/50 pt-3 xl:flex-nowrap xl:border-t-0 xl:pt-0">
          {canOpenAlertEntity(alert) && entityHref ? (
            <Link
              to={entityHref}
              className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary sm:h-8 sm:w-8"
              title={t('alertCardOpenRecord')}
              aria-label={t('alertCardOpenRecord')}
            >
              <ExternalLink />
            </Link>
          ) : null}
          {canEdit ? <>
            <Button size="sm" variant="outline" className="gap-1 text-xs h-11 sm:h-8" onClick={() => onManage(alert)}><UserRoundCog /> {t('alertCardManage')}</Button>
            <Button size="sm" variant="outline" className="gap-1 text-xs h-11 sm:h-8" onClick={() => onDefer(alert)}><Clock /> {t('alertCardDefer')}</Button>
            <Button size="sm" className="gap-1 text-xs h-11 sm:h-8 bg-success text-success-foreground hover:bg-success/90" onClick={() => onResolve(alert)}><CheckCircle /> {t('alertCardResolve')}</Button>
          </> : null}
        </div>
      </div>
    </article>
  );
}
