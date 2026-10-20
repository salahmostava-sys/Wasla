import { useState, useMemo } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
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
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { withLiteralLanguage } from '@app/i18n/literals';

interface Props {
  readonly riders: RiderPerformanceProfile[];
  readonly fleetSummary: FleetPerformanceSummary;
  readonly onRiderClick?: (riderId: string) => void;
}

function severityClasses(severity: InsightSeverity) {
  switch (severity) {
    case 'success':
      return {
        badge: 'bg-success/10 text-success border-success/20',
        bg: 'bg-success/[0.03] border-success/30',
        icon: TrendingUp,
      };
    case 'warning':
      return {
        badge: 'bg-warning/10 text-warning border-warning/20',
        bg: 'bg-warning/[0.03] border-warning/30',
        icon: AlertTriangle,
      };
    case 'critical':
      return {
        badge: 'bg-destructive/10 text-destructive border-destructive/20',
        bg: 'bg-destructive/[0.03] border-destructive/30',
        icon: AlertTriangle,
      };
    default:
      return {
        badge: 'bg-info/10 text-info border-info/20',
        bg: 'bg-info/[0.03] border-info/30',
        icon: Lightbulb,
      };
  }
}

function recommendationTypeInfo(type: RecommendationType, t: TFunction) {
  switch (type) {
    case 'reward':
      return {
        titlePrefix: t('dashAiRecReward'),
        icon: Award,
        colorClass: 'text-success bg-success/10 border-success/20',
      };
    case 'follow_up':
      return {
        titlePrefix: t('dashAiRecFollowUp'),
        icon: AlertTriangle,
        colorClass: 'text-warning bg-warning/10 border-warning/20',
      };
    case 'warning':
      return {
        titlePrefix: t('dashAiRecAbsence'),
        icon: AlertOctagon,
        colorClass: 'text-destructive bg-destructive/10 border-destructive/20',
      };
    case 'improve':
    default:
      return {
        titlePrefix: t('dashAiRecImprove'),
        icon: Zap,
        colorClass: 'text-info bg-info/10 border-info/20',
      };
  }
}

export function DashboardAIInsightsBanner({
  riders,
  fleetSummary,
  onRiderClick,
}: Props) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const [isExpanded, setIsExpanded] = useState(true);

  const { insights, recommendations, summaryText } = useMemo(() => {
    if (!riders || riders.length === 0 || !fleetSummary) {
      return { insights: [], recommendations: [], summaryText: '' };
    }
    // The engine writes its copy in the UI language; rebuilding per language keeps the
    // insight text in step with the headings around it after a language switch.
    return withLiteralLanguage(language, () => generateFleetInsights(riders, fleetSummary));
  }, [riders, fleetSummary, language]);

  const { rewardRec, actionRecs } = useMemo(() => {
    const reward = recommendations.find((r) => r.type === 'reward');
    const actions = recommendations.filter((r) => r.type !== 'reward');
    return { rewardRec: reward, actionRecs: actions };
  }, [recommendations]);

  if (!summaryText && insights.length === 0 && recommendations.length === 0) {
    return null;
  }

  return (
    <div className="bg-card shadow-card rounded-lg border border-primary/20 overflow-hidden">
      {/* Header Bar */}
      <div className="p-4 sm:p-5 flex items-center justify-between gap-3 bg-gradient-to-r rtl:bg-gradient-to-l from-primary/[0.04] via-transparent to-transparent">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-primary/10 text-primary">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-foreground">
                {t('dashAiTitle')}
              </h3>
              <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-primary/15 text-primary">
                {t('dashAiEngineBadge')}
              </span>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              {t('dashAiSubtitle')}
            </p>
          </div>
        </div>

        <Button
          variant="ghost"
          size="sm"
          onClick={() => setIsExpanded((prev) => !prev)}
          aria-expanded={isExpanded}
          className="gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground"
        >
          <span>{isExpanded ? t('dashAiCollapse') : t('dashAiExpand')}</span>
          {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </Button>
      </div>

      {isExpanded && (
        <div className="p-4 sm:p-5 pt-0 space-y-4 border-t border-border/30">
          {/* 1. Executive Brief Narrative */}
          {summaryText && (
            <div className="p-3.5 rounded-xl bg-muted/30 border border-border/40 flex items-start gap-3">
              <Lightbulb className="w-4 h-4 text-primary shrink-0 mt-0.5" />
              <p className="text-sm text-foreground leading-relaxed font-medium">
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
                    <span className="text-sm font-medium text-foreground leading-snug">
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
                <span className="text-sm font-bold text-foreground flex items-center gap-1.5">
                  <Zap size={13} className="text-primary" />
                  {t('dashAiActionsTitle')}
                </span>
                <span className="text-xs text-muted-foreground font-mono">
                  {t('dashAiActionsCount', { count: actionRecs.length + (rewardRec ? 1 : 0) })}
                </span>
              </div>

              {rewardRec && (
                <div className="p-3.5 rounded-xl bg-success/[0.04] border border-success/20 flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <div className="p-2 rounded-lg bg-success/10 text-success shrink-0">
                      <Award size={18} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-foreground">
                          {rewardRec.title}
                        </span>
                        <span className="text-xs font-bold px-2 py-0.5 rounded-md border text-success bg-success/10 border-success/20">
                          {t('dashAiRecReward')}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">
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
                          className="h-7 text-xs font-bold px-2.5 rounded-lg border-success/30 bg-success/10 hover:bg-success/20 text-foreground"
                        >
                          {rider.employeeName}
                          <span className="text-xs text-muted-foreground font-normal font-mono ms-1">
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
                    const typeInfo = recommendationTypeInfo(rec.type, t);
                    const Icon = typeInfo.icon;
                    return (
                      <div
                        key={rec.id}
                        className="p-3.5 rounded-xl bg-muted/20 border border-border/40 flex flex-col justify-between gap-3"
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-bold text-foreground truncate">
                              {rec.title}
                            </span>
                            <span className={`text-xs font-bold px-2 py-0.5 rounded-md border flex items-center gap-1 shrink-0 ${typeInfo.colorClass}`}>
                              <Icon size={11} />
                              {typeInfo.titlePrefix}
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground leading-relaxed">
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
                                  className="h-auto p-0 text-sm font-bold text-foreground hover:text-primary transition-colors text-start truncate justify-start"
                                >
                                  {rider.employeeName}
                                </Button>
                                <div className="flex items-center gap-1 text-xs text-muted-foreground shrink-0">
                                  <span>{rider.reason}</span>
                                  <ChevronRight size={11} className="text-primary rtl:rotate-180" aria-hidden />
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="pt-2 border-t border-border/30">
                            <span className="text-xs text-muted-foreground flex items-center gap-1.5 font-medium">
                              <CheckCircle2 size={13} className="text-success shrink-0" />
                              {t('dashAiNoCases')}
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
