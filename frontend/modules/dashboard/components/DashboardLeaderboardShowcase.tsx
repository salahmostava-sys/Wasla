import { Trophy, TrendingUp, Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { localizedCityLabel } from '@modules/employees/lib/employeeCity';
import type { TFunction } from 'i18next';
import type { PerformanceRankingEntry } from '@services/performanceService';
import { ScoreRing } from './PerformanceScoreBadge';
import { Button } from '@shared/components/ui/button';

interface Props {
  readonly topPerformers: PerformanceRankingEntry[];
  readonly mostImproved: PerformanceRankingEntry[];
  /** The same performance score the detailed table shows, so the two never disagree. */
  readonly scoreByEmployeeId?: ReadonlyMap<string, number>;
  readonly onRiderClick?: (riderId: string) => void;
}

/**
 * Rank 1 carries the primary accent; 2nd and 3rd are neutral. The label states the
 * place, so colour is not needed to tell them apart (DESIGN.md §2/§8: no decorative
 * gold/silver/bronze palette).
 */
function medalBadge(rank: number, t: TFunction) {
  if (rank === 1) return { color: 'bg-primary text-primary-foreground', label: t('dashMedalFirst') };
  if (rank === 2) return { color: 'bg-muted text-foreground border border-border', label: t('dashMedalSecond') };
  if (rank === 3) return { color: 'bg-muted text-foreground border border-border', label: t('dashMedalThird') };
  return { color: 'bg-muted text-muted-foreground', label: `#${rank}` };
}

export function DashboardLeaderboardShowcase({ topPerformers, mostImproved, scoreByEmployeeId, onRiderClick }: Props) {
  const { t, i18n } = useTranslation();
  const leaders = topPerformers.slice(0, 3);
  const risers = mostImproved.slice(0, 3);

  if (leaders.length === 0 && risers.length === 0) {
    return null;
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
      {/* 1. منصة التتويج والأبطال */}
      <div className="bg-card shadow-card rounded-lg p-5 border border-border/50 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-border/40">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-primary/10 text-primary">
              <Trophy className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-foreground">{t('dashPodiumTitle')}</h3>
              <p className="text-xs text-muted-foreground mt-0.5">{t('dashPodiumSubtitle')}</p>
            </div>
          </div>
          <span className="text-xs font-bold text-primary bg-primary/10 px-2 py-0.5 rounded-md">{t('dashTop3')}</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {leaders.map((leader) => {
            const medal = medalBadge(leader.rank, t);
            // No invented fallback: the ring used to show 85 for every rider without a
            // personal target, contradicting the score in the table below it.
            const score = scoreByEmployeeId?.get(leader.employeeId);
            return (
              <div
                key={leader.employeeId}
                className="bg-muted/25 rounded-xl p-3.5 border border-border/40 hover:border-primary/40 transition-colors flex flex-col justify-between gap-3 text-center relative overflow-hidden"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${medal.color}`}>
                    {medal.label}
                  </span>
                  {score === undefined ? null : <ScoreRing score={score} />}
                </div>

                <div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => onRiderClick?.(leader.employeeId)}
                    className="h-auto p-0 text-sm font-bold text-foreground hover:text-primary transition-colors truncate block w-full text-center justify-center"
                    title={leader.employeeName}
                  >
                    {leader.employeeName}
                  </Button>
                  <span className="text-xs text-muted-foreground mt-0.5 block">
                    {localizedCityLabel(leader.city, i18n.language) || t('dashFieldFleet')}
                  </span>
                </div>

                <div className="pt-2 border-t border-border/30 flex items-center justify-around">
                  <div>
                    <span className="text-base font-semibold text-foreground font-mono block">
                      {leader.totalOrders.toLocaleString('en-US')}
                    </span>
                    <span className="text-xs text-muted-foreground block">{t('dashOrdersCompleted')}</span>
                  </div>
                  <div className="w-[1px] h-6 bg-border/40" />
                  <div>
                    <span className="text-xs font-bold text-primary font-mono block">
                      {leader.avgOrdersPerDay.toFixed(1)}
                    </span>
                    <span className="text-xs text-muted-foreground block">{t('dashPerDay')}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 2. فرسان الصعود وأعلى قفزة نمو */}
      <div className="bg-card shadow-card rounded-lg p-5 border border-border/50 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-border/40">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-success/10 text-success">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-foreground">{t('dashRisersTitle')}</h3>
              <p className="text-xs text-muted-foreground mt-0.5">{t('dashRisersSubtitle')}</p>
            </div>
          </div>
          <span className="text-xs font-bold text-success bg-success/10 px-2 py-0.5 rounded-md flex items-center gap-1">
            <Sparkles size={12} aria-hidden />
            {t('dashMostImproved')}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {risers.map((riser) => (
            <div
              key={riser.employeeId}
              className="bg-muted/25 rounded-xl p-3.5 border border-border/40 hover:border-success/40 transition-colors flex flex-col justify-between gap-3 text-center"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-success/15 text-success font-mono">
                  {t('dashGrowthPct', { value: (riser.growthPct || 0).toFixed(1) })}
                </span>
                <span className="text-xs font-semibold text-muted-foreground">
                  {t('dashRankNumber', { rank: riser.rank })}
                </span>
              </div>

              <div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onRiderClick?.(riser.employeeId)}
                  className="h-auto p-0 text-sm font-bold text-foreground hover:text-primary transition-colors truncate block w-full text-center justify-center"
                  title={riser.employeeName}
                >
                  {riser.employeeName}
                </Button>
                <span className="text-xs text-muted-foreground mt-0.5 block">
                  {localizedCityLabel(riser.city, i18n.language) || t('dashFieldFleet')}
                </span>
              </div>

              <div className="pt-2 border-t border-border/30 flex items-center justify-around">
                <div>
                  <span className="text-base font-semibold text-foreground font-mono block">
                    {riser.totalOrders.toLocaleString('en-US')}
                  </span>
                  <span className="text-xs text-muted-foreground block">{t('dashOrdersCompleted')}</span>
                </div>
                <div className="w-[1px] h-6 bg-border/40" />
                <div>
                  <span className="text-xs font-bold text-success font-mono block">
                    {riser.activeDays}
                  </span>
                  <span className="text-xs text-muted-foreground block">{t('dashActiveDays')}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
