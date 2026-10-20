import { AlertTriangle, TrendingDown, Clock, Target, AlertCircle, ChevronRight, ShieldAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { PerformanceAlert } from '@services/performanceService';
import { Button } from '@shared/components/ui/button';

interface Props {
  readonly alerts: PerformanceAlert[];
  readonly onRiderClick?: (riderId: string) => void;
}

/**
 * One semantic colour per meaning (DESIGN.md §2): a falling delta is an error,
 * every "needs attention" signal is a warning. The icon and label tell the
 * warning kinds apart, so they no longer need orange/purple variants.
 */
function alertBadge(type: PerformanceAlert['alertType'], t: TFunction) {
  switch (type) {
    case 'declining':
      return {
        label: t('dashAlertDeclining'),
        icon: TrendingDown,
        color: 'text-destructive bg-destructive/10 border-destructive/20',
      };
    case 'inactive_recently':
      return {
        label: t('dashAlertInactive'),
        icon: Clock,
        color: 'text-warning bg-warning/10 border-warning/20',
      };
    case 'below_target':
      return {
        label: t('dashAlertBelowTarget'),
        icon: Target,
        color: 'text-warning bg-warning/10 border-warning/20',
      };
    case 'low_consistency':
      return {
        label: t('dashAlertLowConsistency'),
        icon: AlertCircle,
        color: 'text-warning bg-warning/10 border-warning/20',
      };
    default:
      return {
        label: t('dashAlertGeneric'),
        icon: AlertTriangle,
        color: 'text-muted-foreground bg-muted border-border',
      };
  }
}

export function DashboardPerformanceAlertsRadar({ alerts, onRiderClick }: Props) {
  const { t } = useTranslation();
  if (!alerts || alerts.length === 0) {
    return null;
  }

  // فرز حسب درجة الخطورة: high ثم medium ثم low
  const severityWeight = { high: 3, medium: 2, low: 1 };
  const sortedAlerts = [...alerts].sort((a, b) => severityWeight[b.severity] - severityWeight[a.severity]);
  const highRiskCount = alerts.filter(a => a.severity === 'high').length;

  return (
    <div className="bg-card shadow-card rounded-lg p-5 border border-border/50 space-y-4">
      <div className="flex items-center justify-between gap-3 pb-3 border-b border-border/40">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-destructive/10 text-destructive">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
              {t('dashAlertsTitle')}
              {highRiskCount > 0 && (
                <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-destructive/15 text-destructive">
                  {t('dashAlertsCritical', { count: highRiskCount })}
                </span>
              )}
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              {t('dashAlertsSubtitle')}
            </p>
          </div>
        </div>
        <span className="text-xs font-bold text-muted-foreground font-mono">
          {t('dashAlertsCount', { count: alerts.length })}
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {sortedAlerts.slice(0, 6).map((alert, idx) => {
          const badge = alertBadge(alert.alertType, t);
          const Icon = badge.icon;
          const isHigh = alert.severity === 'high';

          return (
            <div
              key={`${alert.employeeId ?? idx}-${alert.alertType}`}
              className={`p-3 rounded-xl border transition-colors flex flex-col justify-between gap-2.5 ${isHigh ? 'bg-destructive/[0.03] border-destructive/30' : 'bg-muted/20 border-border/50'}`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  {alert.employeeId ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => alert.employeeId && onRiderClick?.(alert.employeeId)}
                      className="h-auto p-0 text-sm font-bold text-foreground hover:text-primary transition-colors text-start truncate block max-w-[180px] justify-start"
                    >
                      {alert.employeeName || t('dashAlertUnknownRider')}
                    </Button>
                  ) : (
                    <span className="text-sm font-bold text-foreground truncate block">
                      {alert.employeeName || t('dashAlertFleetWide')}
                    </span>
                  )}
                  <span className="text-xs text-muted-foreground mt-0.5 block">
                    {alert.lastActiveDate
                      ? t('dashAlertLastActive', { date: alert.lastActiveDate })
                      : t('dashAlertWorkDaysInMonth', { count: alert.activeDays ?? 0 })}
                  </span>
                </div>

                <span className={`text-xs font-bold px-2 py-0.5 rounded-md border flex items-center gap-1 shrink-0 ${badge.color}`}>
                  <Icon size={11} aria-hidden />
                  {badge.label}
                </span>
              </div>

              <div className="flex items-center justify-between text-xs pt-1.5 border-t border-border/30">
                <div className="text-muted-foreground">
                  {alert.growthPct !== undefined && alert.growthPct !== null ? (
                    <span className={alert.growthPct < 0 ? 'text-destructive font-bold font-mono' : 'text-foreground font-mono'}>
                      {t('dashAlertChange', { value: alert.growthPct.toFixed(1) })}
                    </span>
                  ) : alert.targetAchievementPct !== undefined ? (
                    <span className="font-mono">
                      {t('dashAlertTargetAchievement', { value: alert.targetAchievementPct.toFixed(0) })}
                    </span>
                  ) : (
                    <span>{t('dashAlertTotalOrders', { count: alert.totalOrders ?? 0 })}</span>
                  )}
                </div>

                {alert.employeeId && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => alert.employeeId && onRiderClick?.(alert.employeeId)}
                    className="h-auto p-0 text-xs font-semibold text-primary hover:underline flex items-center gap-0.5 justify-end"
                  >
                    <span>{t('dashAlertOpenProfile')}</span>
                    {/* Forward chevron: right in LTR, mirrored to the left in RTL. */}
                    <ChevronRight size={12} className="rtl:rotate-180" aria-hidden />
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
