import { useState, useMemo } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Lightbulb,
  Sparkles,
  TrendingUp,
  Zap,
} from 'lucide-react';
import {
  generateFleetInsights,
  type InsightSeverity,
  type RecommendationType,
} from '@modules/dashboard/lib/aiInsightsEngine';
import type {
  FleetPerformanceSummary,
  RiderPerformanceProfile,
} from '@modules/dashboard/lib/performanceEngine';
import { Button } from '@shared/components/ui/button';

interface Props {
  readonly riders: RiderPerformanceProfile[];
  readonly fleetSummary: FleetPerformanceSummary;
  readonly onRiderClick?: (riderId: string) => void;
}

function severityClasses(severity: InsightSeverity) {
  switch (severity) {
    case 'success':
      return {
        badge: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
        bg: 'bg-emerald-500/[0.03] border-emerald-500/30',
        icon: TrendingUp,
      };
    case 'warning':
      return {
        badge: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20',
        bg: 'bg-amber-500/[0.03] border-amber-500/30',
        icon: AlertTriangle,
      };
    case 'critical':
      return {
        badge: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20',
        bg: 'bg-rose-500/[0.03] border-rose-500/30',
        icon: AlertTriangle,
      };
    default:
      return {
        badge: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20',
        bg: 'bg-blue-500/[0.03] border-blue-500/30',
        icon: Lightbulb,
      };
  }
}

function recommendationTypeInfo(type: RecommendationType) {
  switch (type) {
    case 'reward':
      return {
        titlePrefix: 'تكريم ومكافآت تشجيعية',
        icon: Award,
        colorClass: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
      };
    case 'follow_up':
      return {
        titlePrefix: 'متابعة ميدانية',
        icon: AlertTriangle,
        colorClass: 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/20',
      };
    case 'warning':
      return {
        titlePrefix: 'غياب وانقطاع',
        icon: AlertOctagon,
        colorClass: 'text-rose-600 dark:text-rose-400 bg-rose-500/10 border-rose-500/20',
      };
    case 'improve':
    default:
      return {
        titlePrefix: 'خطة تطوير الأداء',
        icon: Zap,
        colorClass: 'text-blue-600 dark:text-blue-400 bg-blue-500/10 border-blue-500/20',
      };
  }
}

export function DashboardAIInsightsBanner({
  riders,
  fleetSummary,
  onRiderClick,
}: Props) {
  const [isExpanded, setIsExpanded] = useState(true);

  const { insights, recommendations, summaryText } = useMemo(() => {
    if (!riders || riders.length === 0 || !fleetSummary) {
      return { insights: [], recommendations: [], summaryText: '' };
    }
    return generateFleetInsights(riders, fleetSummary);
  }, [riders, fleetSummary]);

  const { rewardRec, actionRecs } = useMemo(() => {
    const reward = recommendations.find((r) => r.type === 'reward');
    const actions = recommendations.filter((r) => r.type !== 'reward');
    return { rewardRec: reward, actionRecs: actions };
  }, [recommendations]);

  if (!summaryText && insights.length === 0 && recommendations.length === 0) {
    return null;
  }

  return (
    <div className="bg-card shadow-card rounded-2xl border border-primary/20 overflow-hidden">
      {/* Header Bar */}
      <div className="p-4 sm:p-5 flex items-center justify-between gap-3 bg-gradient-to-r from-primary/[0.04] via-transparent to-transparent">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-primary/10 text-primary">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-foreground">
                مركز التحليلات والتوجيه الذكي (AI Operational Insights)
              </h3>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-primary/15 text-primary">
                محرك التوصيات
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              رؤى تشغيلية ذكية وقرارات مقترحة لدعم المشرف الميداني
            </p>
          </div>
        </div>

        <Button
          variant="ghost"
          size="sm"
          onClick={() => setIsExpanded((prev) => !prev)}
          className="gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground"
        >
          <span>{isExpanded ? 'طي التفاصيل' : 'عرض التوصيات'}</span>
          {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </Button>
      </div>

      {isExpanded && (
        <div className="p-4 sm:p-5 pt-0 space-y-4 border-t border-border/30">
          {/* 1. Executive Brief Narrative */}
          {summaryText && (
            <div className="p-3.5 rounded-xl bg-muted/30 border border-border/40 flex items-start gap-3">
              <Lightbulb className="w-4 h-4 text-primary shrink-0 mt-0.5" />
              <p className="text-xs text-foreground leading-relaxed font-medium">
                {summaryText}
              </p>
            </div>
          )}

          {/* 2. Key Fast Insights Badges */}
          {insights.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
              {insights.slice(0, 3).map((insight) => {
                const styling = severityClasses(insight.severity);
                const Icon = styling.icon;
                return (
                  <div
                    key={insight.id}
                    className={`p-2.5 rounded-xl border flex items-center gap-2.5 ${styling.bg}`}
                  >
                    <div className={`p-1.5 rounded-lg shrink-0 ${styling.badge}`}>
                      <Icon size={14} />
                    </div>
                    <span className="text-[11px] font-medium text-foreground leading-snug">
                      {insight.text}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {/* 3. Actionable Operational Recommendations */}
          {(rewardRec || actionRecs.length > 0) && (
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
                  <Zap size={13} className="text-amber-500" />
                  إجراءات وتوجيهات تشغيلية مقترحة
                </span>
                <span className="text-[10px] text-muted-foreground font-mono">
                  {actionRecs.length + (rewardRec ? 1 : 0)} قرارات موصى بها
                </span>
              </div>

              {rewardRec && (
                <div className="p-3.5 rounded-xl bg-emerald-500/[0.04] border border-emerald-500/20 flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0">
                      <Award size={18} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-foreground">
                          {rewardRec.title}
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-md border text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/20">
                          تكريم ومكافآت تشجيعية
                        </span>
                      </div>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        {rewardRec.description}
                      </p>
                    </div>
                  </div>
                  {rewardRec.riders && rewardRec.riders.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {rewardRec.riders.slice(0, 4).map((rider) => (
                        <Button
                          key={rider.employeeId}
                          variant="outline"
                          size="sm"
                          onClick={() => onRiderClick?.(rider.employeeId)}
                          className="h-7 text-[11px] font-bold px-2.5 rounded-lg border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-foreground"
                        >
                          {rider.employeeName}
                          <span className="text-[10px] text-muted-foreground font-normal font-mono mr-1">
                            ({rider.reason.split('—')[0]?.trim()})
                          </span>
                        </Button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {actionRecs.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {actionRecs.map((rec) => {
                    const typeInfo = recommendationTypeInfo(rec.type);
                    const Icon = typeInfo.icon;
                    return (
                      <div
                        key={rec.id}
                        className="p-3.5 rounded-xl bg-muted/20 border border-border/40 flex flex-col justify-between gap-3"
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-foreground truncate">
                              {rec.title}
                            </span>
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border flex items-center gap-1 shrink-0 ${typeInfo.colorClass}`}>
                              <Icon size={11} />
                              {typeInfo.titlePrefix}
                            </span>
                          </div>
                          <p className="text-[11px] text-muted-foreground leading-relaxed">
                            {rec.description}
                          </p>
                        </div>

                        {rec.riders && rec.riders.length > 0 ? (
                          <div className="pt-2 border-t border-border/30 space-y-1.5">
                            {rec.riders.slice(0, 3).map((rider) => (
                              <div
                                key={rider.employeeId}
                                className="flex items-center justify-between gap-2 text-xs"
                              >
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => onRiderClick?.(rider.employeeId)}
                                  className="h-auto p-0 text-xs font-bold text-foreground hover:text-primary transition-colors text-start truncate justify-start"
                                >
                                  {rider.employeeName}
                                </Button>
                                <div className="flex items-center gap-1 text-[10px] text-muted-foreground shrink-0">
                                  <span>{rider.reason}</span>
                                  <ChevronLeft size={11} className="text-primary" />
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="pt-2 border-t border-border/30">
                            <span className="text-[11px] text-muted-foreground flex items-center gap-1.5 font-medium">
                              <CheckCircle2 size={13} className="text-emerald-500 shrink-0" />
                              لا توجد حالات حالياً — الوضع مستقر
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
