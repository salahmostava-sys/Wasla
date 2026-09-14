import { Trophy, TrendingUp, Sparkles } from 'lucide-react';
import type { PerformanceRankingEntry } from '@services/performanceService';
import { ScoreRing } from './PerformanceScoreBadge';
import { Button } from '@shared/components/ui/button';

interface Props {
  readonly topPerformers: PerformanceRankingEntry[];
  readonly mostImproved: PerformanceRankingEntry[];
  readonly onRiderClick?: (riderId: string) => void;
}

function medalBadge(rank: number) {
  if (rank === 1) return { color: 'bg-amber-500 text-white', label: 'المركز الأول' };
  if (rank === 2) return { color: 'bg-slate-400 text-white', label: 'المركز الثاني' };
  if (rank === 3) return { color: 'bg-amber-700 text-white', label: 'المركز الثالث' };
  return { color: 'bg-muted text-muted-foreground', label: `#${rank}` };
}

export function DashboardLeaderboardShowcase({ topPerformers, mostImproved, onRiderClick }: Props) {
  const leaders = topPerformers.slice(0, 3);
  const risers = mostImproved.slice(0, 3);

  if (leaders.length === 0 && risers.length === 0) {
    return null;
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
      {/* 1. منصة التتويج والأبطال */}
      <div className="bg-card shadow-card rounded-2xl p-5 border border-border/50 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-border/40">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-600">
              <Trophy className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-foreground">منصة التتويج وأبطال الإنتاجية</h3>
              <p className="text-[11px] text-muted-foreground mt-0.5">المناديب أصحاب أعلى معدلات تسليم خلال الشهر</p>
            </div>
          </div>
          <span className="text-xs font-bold text-amber-600 bg-amber-500/10 px-2 py-0.5 rounded-md">Top 3</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {leaders.map((leader) => {
            const medal = medalBadge(leader.rank);
            return (
              <div
                key={leader.employeeId}
                className="bg-muted/25 rounded-xl p-3.5 border border-border/40 hover:border-amber-500/40 transition-all flex flex-col justify-between gap-3 text-center relative overflow-hidden"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${medal.color}`}>
                    {medal.label}
                  </span>
                  <ScoreRing score={Math.round(leader.targetAchievementPct || 85)} />
                </div>

                <div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => onRiderClick?.(leader.employeeId)}
                    className="h-auto p-0 text-xs font-bold text-foreground hover:text-primary transition-colors truncate block w-full text-center justify-center"
                    title={leader.employeeName}
                  >
                    {leader.employeeName}
                  </Button>
                  <span className="text-[10px] text-muted-foreground mt-0.5 block">
                    {leader.city || 'الأسطول الميداني'}
                  </span>
                </div>

                <div className="pt-2 border-t border-border/30 flex items-center justify-around">
                  <div>
                    <span className="text-base font-black text-foreground font-mono block">
                      {leader.totalOrders.toLocaleString('en-US')}
                    </span>
                    <span className="text-[9px] text-muted-foreground block">طلب منجز</span>
                  </div>
                  <div className="w-[1px] h-6 bg-border/40" />
                  <div>
                    <span className="text-xs font-bold text-primary font-mono block">
                      {leader.avgOrdersPerDay.toFixed(1)}
                    </span>
                    <span className="text-[9px] text-muted-foreground block">يومياً</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 2. فرسان الصعود وأعلى قفزة نمو */}
      <div className="bg-card shadow-card rounded-2xl p-5 border border-border/50 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-border/40">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-600">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-foreground">فرسان الصعود والقفزات الإيجابية</h3>
              <p className="text-[11px] text-muted-foreground mt-0.5">المناديب المحققون لأعلى نسب تطور في إنجاز الطلبات</p>
            </div>
          </div>
          <span className="text-xs font-bold text-emerald-600 bg-emerald-500/10 px-2 py-0.5 rounded-md flex items-center gap-1">
            <Sparkles size={12} />
            Most Improved
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {risers.map((riser) => (
            <div
              key={riser.employeeId}
              className="bg-muted/25 rounded-xl p-3.5 border border-border/40 hover:border-emerald-500/40 transition-all flex flex-col justify-between gap-3 text-center"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-mono">
                  +{(riser.growthPct || 0).toFixed(1)}% نمو
                </span>
                <span className="text-[10px] font-semibold text-muted-foreground">
                  رتبة #{riser.rank}
                </span>
              </div>

              <div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onRiderClick?.(riser.employeeId)}
                  className="h-auto p-0 text-xs font-bold text-foreground hover:text-primary transition-colors truncate block w-full text-center justify-center"
                  title={riser.employeeName}
                >
                  {riser.employeeName}
                </Button>
                <span className="text-[10px] text-muted-foreground mt-0.5 block">
                  {riser.city || 'الأسطول الميداني'}
                </span>
              </div>

              <div className="pt-2 border-t border-border/30 flex items-center justify-around">
                <div>
                  <span className="text-base font-black text-foreground font-mono block">
                    {riser.totalOrders.toLocaleString('en-US')}
                  </span>
                  <span className="text-[9px] text-muted-foreground block">طلب منجز</span>
                </div>
                <div className="w-[1px] h-6 bg-border/40" />
                <div>
                  <span className="text-xs font-bold text-emerald-600 font-mono block">
                    {riser.activeDays}
                  </span>
                  <span className="text-[9px] text-muted-foreground block">أيام نشطة</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
