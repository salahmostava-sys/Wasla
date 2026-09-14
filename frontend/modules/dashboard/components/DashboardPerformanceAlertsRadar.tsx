import { AlertTriangle, TrendingDown, Clock, Target, AlertCircle, ChevronLeft, ShieldAlert } from 'lucide-react';
import type { PerformanceAlert } from '@services/performanceService';
import { Button } from '@shared/components/ui/button';

interface Props {
  readonly alerts: PerformanceAlert[];
  readonly onRiderClick?: (riderId: string) => void;
}

function alertBadge(type: PerformanceAlert['alertType']) {
  switch (type) {
    case 'declining':
      return {
        label: 'هبوط في الإنتاجية',
        icon: TrendingDown,
        color: 'text-rose-600 bg-rose-500/10 border-rose-500/20',
      };
    case 'inactive_recently':
      return {
        label: 'خامل مؤخراً',
        icon: Clock,
        color: 'text-amber-600 bg-amber-500/10 border-amber-500/20',
      };
    case 'below_target':
      return {
        label: 'دون المستهدف',
        icon: Target,
        color: 'text-orange-600 bg-orange-500/10 border-orange-500/20',
      };
    case 'low_consistency':
      return {
        label: 'تذبذب في الالتزام',
        icon: AlertCircle,
        color: 'text-purple-600 bg-purple-500/10 border-purple-500/20',
      };
    default:
      return {
        label: 'تنبيه أداء',
        icon: AlertTriangle,
        color: 'text-muted-foreground bg-muted border-border',
      };
  }
}

export function DashboardPerformanceAlertsRadar({ alerts, onRiderClick }: Props) {
  if (!alerts || alerts.length === 0) {
    return null;
  }

  // فرز حسب درجة الخطورة: high ثم medium ثم low
  const severityWeight = { high: 3, medium: 2, low: 1 };
  const sortedAlerts = [...alerts].sort((a, b) => severityWeight[b.severity] - severityWeight[a.severity]);
  const highRiskCount = alerts.filter(a => a.severity === 'high').length;

  return (
    <div className="bg-card shadow-card rounded-2xl p-5 border border-border/50 space-y-4">
      <div className="flex items-center justify-between gap-3 pb-3 border-b border-border/40">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-rose-500/10 text-rose-600">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
              رادار التنبيهات التشغيلية ومخاطر الأداء
              {highRiskCount > 0 && (
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-600 dark:text-rose-400">
                  {highRiskCount} حالة حرجة
                </span>
              )}
            </h3>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              مناديب بحاجة لتدخل ميداني سريع لتفادي هبوط الإنتاجية أو الانقطاع
            </p>
          </div>
        </div>
        <span className="text-xs font-bold text-muted-foreground font-mono">
          {alerts.length} تنبيه
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {sortedAlerts.slice(0, 6).map((alert, idx) => {
          const badge = alertBadge(alert.alertType);
          const Icon = badge.icon;
          const isHigh = alert.severity === 'high';

          return (
            <div
              key={`${alert.employeeId ?? idx}-${alert.alertType}`}
              className={`p-3 rounded-xl border transition-all flex flex-col justify-between gap-2.5 ${isHigh ? 'bg-rose-500/[0.03] border-rose-500/30' : 'bg-muted/20 border-border/50'}`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  {alert.employeeId ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => alert.employeeId && onRiderClick?.(alert.employeeId)}
                      className="h-auto p-0 text-xs font-bold text-foreground hover:text-primary transition-colors text-start truncate block max-w-[180px] justify-start"
                    >
                      {alert.employeeName || 'مندوب غير محدد'}
                    </Button>
                  ) : (
                    <span className="text-xs font-bold text-foreground truncate block">
                      {alert.employeeName || 'تنبيه أسطول عام'}
                    </span>
                  )}
                  <span className="text-[10px] text-muted-foreground mt-0.5 block">
                    {alert.lastActiveDate ? `آخر نشاط: ${alert.lastActiveDate}` : `${alert.activeDays ?? 0} أيام عمل في الشهر`}
                  </span>
                </div>

                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border flex items-center gap-1 shrink-0 ${badge.color}`}>
                  <Icon size={11} />
                  {badge.label}
                </span>
              </div>

              <div className="flex items-center justify-between text-[11px] pt-1.5 border-t border-border/30">
                <div className="text-muted-foreground">
                  {alert.growthPct !== undefined && alert.growthPct !== null ? (
                    <span className={alert.growthPct < 0 ? 'text-rose-500 font-bold font-mono' : 'text-foreground font-mono'}>
                      تغير: {alert.growthPct.toFixed(1)}%
                    </span>
                  ) : alert.targetAchievementPct !== undefined ? (
                    <span className="font-mono">
                      إنجاز الهدف: {alert.targetAchievementPct.toFixed(0)}%
                    </span>
                  ) : (
                    <span>إجمالي الطلبات: {alert.totalOrders ?? 0}</span>
                  )}
                </div>

                {alert.employeeId && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => alert.employeeId && onRiderClick?.(alert.employeeId)}
                    className="h-auto p-0 text-[10px] font-semibold text-primary hover:underline flex items-center gap-0.5 justify-end"
                  >
                    <span>فتح الملف</span>
                    <ChevronLeft size={12} />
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
