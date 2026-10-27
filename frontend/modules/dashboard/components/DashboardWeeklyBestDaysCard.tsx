import { useMemo, useState } from 'react';
import {
  CalendarDays,
  CalendarCheck,
  Crown,
  TrendingUp,
  TrendingDown,
  Award,
  ListOrdered,
  ChevronRight,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  computeBestDaysAnalytics,
  computeWeeklyBreakdown,
  type PeakDayItem,
} from '@modules/dashboard/lib/performanceEngine';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@shared/components/ui/dialog';
import { Button } from '@shared/components/ui/button';
import { ProgressFill } from '@shared/components/ui/progress-indicators';

interface Props {
  readonly dailyTrend?: Array<{ date: string; orders: number }>;
}

/** Rank 1 carries the primary accent; the number states the place (no decorative medal palette). */
function getRankBadgeStyle(idx: number): string {
  if (idx === 0) return 'bg-primary text-primary-foreground font-semibold shadow-sm';
  if (idx === 1) return 'bg-muted text-foreground border border-border font-bold';
  if (idx === 2) return 'bg-muted text-foreground border border-border font-bold';
  return 'bg-muted text-muted-foreground font-semibold';
}

export function DashboardWeeklyBestDaysCard({ dailyTrend = [] }: Props) {
  const { t } = useTranslation();
  const [isModalOpen, setIsModalOpen] = useState(false);

  const weeklyData = useMemo(() => computeWeeklyBreakdown(dailyTrend), [dailyTrend]);
  const bestDaysData = useMemo(() => computeBestDaysAnalytics(dailyTrend), [dailyTrend]);

  if (!dailyTrend || dailyTrend.length === 0) {
    return null;
  }

  const topPeakDay: PeakDayItem | undefined = bestDaysData.allSortedDays[0];
  const totalActiveDaysCount = bestDaysData.allSortedDays.length;

  return (
    <>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* 1. Weekly Breakdown Card */}
        <div className="lg:col-span-7 bg-card shadow-card rounded-lg p-5 border border-border/50 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-border/40">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-primary/10 text-primary">
                <CalendarDays className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-foreground">{t('dashWeeksCompareTitle')}</h3>
                <p className="text-xs text-muted-foreground">{t('dashWeeksCompareSub')}</p>
              </div>
            </div>
            <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-secondary text-secondary-foreground">
              {t('dashWeeksCount', { count: weeklyData.length })}
            </span>
          </div>

          <div className="space-y-3">
            {weeklyData.map((week) => {
              const hasGrowth = week.growthVsPrevWeekPct !== null;
              const isPositive = (week.growthVsPrevWeekPct ?? 0) >= 0;

              return (
                <div
                  key={week.weekNumber}
                  className="p-3.5 rounded-xl bg-muted/30 border border-border/30 hover:bg-muted/50 transition-colors space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-primary/10 text-primary">
                        W{week.weekNumber}
                      </span>
                      <span className="text-sm font-bold text-foreground">{week.label}</span>
                      <span className="text-xs text-muted-foreground">({week.dayRangeLabel})</span>
                    </div>

                    <div className="flex items-center gap-3">
                      {hasGrowth && (
                        <span
                          title={t('dashWeekPaceChangeHint')}
                          className={`inline-flex items-center text-xs font-bold px-2 py-0.5 rounded-full ${
                            isPositive
                              ? 'bg-success/10 text-success'
                              : 'bg-destructive/10 text-destructive'
                          }`}
                        >
                          {isPositive ? (
                            <TrendingUp className="w-3 h-3 me-1" />
                          ) : (
                            <TrendingDown className="w-3 h-3 me-1" />
                          )}
                          {isPositive ? '+' : ''}
                          {week.growthVsPrevWeekPct}%
                        </span>
                      )}

                      <span className="text-sm font-semibold text-foreground">
                        {week.totalOrders.toLocaleString('en-US')}{' '}
                        <span className="text-xs font-normal text-muted-foreground">{t('dashOrdersUnit')}</span>
                      </span>
                    </div>
                  </div>

                  {/* Progress bar */}
                  <div className="flex items-center gap-3 text-xs text-muted-foreground pt-1">
                    <div className="flex-1 bg-muted rounded-full h-2 overflow-hidden">
                      <ProgressFill
                        value={Math.min(100, Math.max(5, week.shareOfTotalPct))}
                        className="bg-primary rounded-full"
                      />
                    </div>
                    <span className="font-semibold text-foreground min-w-[45px] text-end">
                      {t('dashShareOfMonth', { pct: week.shareOfTotalPct })}
                    </span>
                  </div>

                  <div className="text-xs text-muted-foreground flex justify-between pt-0.5">
                    <span>{t('dashWeekActiveDays', { count: week.activeDaysCount })}</span>
                    <span>{t('dashWeekDailyRate', { value: week.avgDailyOrders.toLocaleString('en-US') })}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 2. Best Days Analysis Card */}
        <div className="lg:col-span-5 bg-card shadow-card rounded-lg p-5 border border-border/50 space-y-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-border/40 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-primary/10 text-primary">
                  <Crown className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-foreground">{t('dashBestDaysTitle')}</h3>
                  <p className="text-xs text-muted-foreground">{t('dashBestDaysSub')}</p>
                </div>
              </div>
            </div>

            {/* Peak Record Highlight */}
            {topPeakDay && (
              <div className="p-4 rounded-xl bg-primary/5 border border-primary/20 text-foreground mb-4 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Award className="w-5 h-5 text-primary" />
                    <span className="text-sm font-bold text-primary">
                      {t('dashPeakDayTitle')}
                    </span>
                  </div>
                  <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-primary/10 text-primary">
                    {t('dashRecordNumberOne')}
                  </span>
                </div>
                <div className="flex items-baseline justify-between pt-1">
                  <span className="text-base font-semibold text-foreground">
                    {topPeakDay.dayName} - {topPeakDay.date}
                  </span>
                  <span className="text-base font-semibold text-foreground">
                    {topPeakDay.orders.toLocaleString('en-US')} {t('dashOrdersUnit')}
                  </span>
                </div>
              </div>
            )}

            {/* Top Peak Dates */}
            <div className="space-y-2.5">
              <h4 className="text-xs font-bold text-muted-foreground flex items-center gap-1.5">
                <CalendarCheck className="w-3.5 h-3.5" />
                {t('dashTop3Days')}
              </h4>

              {bestDaysData.topPeakDays.map((peak, idx) => (
                <div
                  key={peak.date}
                  className="flex items-center justify-between p-3 rounded-xl bg-muted/40 border border-border/30 hover:bg-muted/60 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`w-6 h-6 rounded-full flex items-center justify-center text-xs ${getRankBadgeStyle(idx)}`}
                    >
                      {idx + 1}
                    </span>
                    <div>
                      <p className="text-sm font-bold text-foreground">
                        {peak.dayName} - {peak.date}
                      </p>
                    </div>
                  </div>

                  <span className="text-sm font-semibold text-foreground">
                    {peak.orders.toLocaleString('en-US')}{' '}
                    <span className="text-xs font-normal text-muted-foreground">{t('dashOrdersUnit')}</span>
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Full Month Modal Trigger Button */}
          {totalActiveDaysCount > 0 && (
            <div className="pt-3 border-t border-border/40">
              <Button
                variant="outline"
                className="w-full flex items-center justify-between gap-2 h-10 border-primary/30 hover:border-primary/60 bg-primary/5 hover:bg-primary/10 text-foreground transition-colors"
                onClick={() => setIsModalOpen(true)}
              >
                <div className="flex items-center gap-2 text-sm font-bold">
                  <ListOrdered className="w-4 h-4 text-primary" />
                  <span>{t('dashShowAllDays', { count: totalActiveDaysCount })}</span>
                </div>
                {/* Forward chevron: points right in LTR, mirrors to the left in RTL. */}
                <ChevronRight className="w-4 h-4 text-muted-foreground rtl:rotate-180" aria-hidden />
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Full Month Ranking Modal */}
      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col p-6 overflow-hidden">
          <DialogHeader className="pb-3 border-b border-border/40 text-end">
            <DialogTitle className="text-lg font-bold flex items-center gap-2">
              <Crown className="w-5 h-5 text-primary" />
              {t('dashAllDaysTitle')}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {t('dashAllDaysSub', { count: totalActiveDaysCount })}
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto space-y-2.5 py-3 pe-1">
            {bestDaysData.allSortedDays.map((dayItem, idx) => {
              const peakOrders = topPeakDay?.orders ?? 1;
              const pctOfPeak = Math.round((dayItem.orders / peakOrders) * 100);

              return (
                <div
                  key={dayItem.date}
                  className={`p-3 rounded-xl border transition-colors space-y-2 ${
                    idx === 0
                      ? 'bg-primary/5 border-primary/30'
                      : 'bg-muted/30 border-border/30 hover:bg-muted/60'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <span
                        className={`w-7 h-7 rounded-full flex items-center justify-center text-xs ${getRankBadgeStyle(idx)}`}
                      >
                        #{idx + 1}
                      </span>
                      <div>
                        <span className="text-sm font-bold text-foreground">
                          {dayItem.dayName}
                        </span>
                        <span className="text-xs text-muted-foreground mx-1.5">•</span>
                        <span className="text-xs font-semibold text-muted-foreground me-2">
                          {dayItem.date}
                        </span>
                        {idx === 0 && (
                          <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-primary text-primary-foreground me-2">
                            {t('dashRecord')}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-semibold text-foreground">
                        {dayItem.orders.toLocaleString('en-US')}
                      </span>
                      <span className="text-xs text-muted-foreground">{t('dashOrdersUnit')}</span>
                    </div>
                  </div>

                  {/* Relative Progress Bar vs Peak */}
                  <div className="flex items-center gap-3 text-xs text-muted-foreground pt-0.5">
                    <div className="flex-1 bg-muted/80 rounded-full h-1.5 overflow-hidden">
                      <ProgressFill
                        value={Math.max(4, pctOfPeak)}
                        className={`rounded-full duration-300 ${idx === 0 ? 'bg-primary' : 'bg-primary/60'}`}
                      />
                    </div>
                    <span className="font-semibold text-muted-foreground min-w-[65px] text-end">
                      {t('dashShareOfPeak', { pct: pctOfPeak })}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
