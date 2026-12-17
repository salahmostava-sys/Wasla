import { useMemo, useState } from 'react';
import {
  CalendarDays,
  CalendarCheck,
  Crown,
  TrendingUp,
  TrendingDown,
  ListOrdered,
  ChevronRight,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { withLiteralLanguage } from '@app/i18n/literals';
import { uiLocale } from '@shared/lib/formatters';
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
import { Skeleton } from '@shared/components/ui/skeleton';
import { TableStatusPanel } from '@shared/components/ui/table-status-panel';

interface Props {
  readonly dailyTrend?: Array<{ date: string; orders: number }>;
  readonly loading?: boolean;
}

/** Rank 1 carries the primary accent; the number states the place (no decorative medal palette). */
function getRankBadgeStyle(idx: number): string {
  if (idx === 0) return 'bg-primary text-primary-foreground font-semibold shadow-sm';
  if (idx === 1 || idx === 2) return 'bg-muted text-foreground border border-border font-bold';
  return 'bg-muted text-muted-foreground font-semibold';
}

function formatLocalizedWeekday(isoDate: string, language: string, fallback: string): string {
  const parsed = new Date(`${isoDate}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return fallback;
  return parsed.toLocaleDateString(uiLocale(language), { weekday: 'long', timeZone: 'UTC' });
}

export function DashboardWeeklyBestDaysCard({ dailyTrend = [], loading = false }: Props) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const [isModalOpen, setIsModalOpen] = useState(false);

  const weeklyData = useMemo(
    () => withLiteralLanguage(language, () => computeWeeklyBreakdown(dailyTrend)),
    [dailyTrend, language],
  );
  const bestDaysData = useMemo(() => computeBestDaysAnalytics(dailyTrend), [dailyTrend]);

  if (loading) {
    return (
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Skeleton className="h-80 rounded-xl bg-card shadow-card lg:col-span-7" />
        <Skeleton className="h-80 rounded-xl bg-card shadow-card lg:col-span-5" />
      </div>
    );
  }

  if (dailyTrend.length === 0) {
    return (
      <TableStatusPanel
        status="empty"
        icon={<CalendarDays aria-hidden className="size-5" />}
        title={t('dashNoTimelineData')}
        description={t('dashNoTimelineDataHint')}
      />
    );
  }

  const topPeakDay: PeakDayItem | undefined = bestDaysData.allSortedDays[0];
  const totalActiveDaysCount = bestDaysData.allSortedDays.length;

  return (
    <>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <section className="ds-section space-y-4 p-5 lg:col-span-7">
          <div className="flex items-center justify-between border-b border-border/40 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="rounded-xl bg-primary/10 p-2 text-primary">
                <CalendarDays className="size-5" aria-hidden />
              </div>
              <div>
                <h2 className="text-sm font-bold text-foreground">{t('dashWeeksCompareTitle')}</h2>
                <p className="text-xs text-muted-foreground">{t('dashWeeksCompareSub')}</p>
              </div>
            </div>
            <span className="rounded-full bg-secondary px-2.5 py-1 text-xs font-medium text-secondary-foreground">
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
                  className="space-y-2 rounded-xl border border-border/40 bg-muted/25 p-3.5 transition-colors hover:bg-muted/45"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded-md bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                        W{week.weekNumber}
                      </span>
                      <span className="text-sm font-bold text-foreground">{week.label}</span>
                      <span className="text-xs text-muted-foreground">
                        ({week.weekNumber === 5 ? t('dashWeek5Range') : week.dayRangeLabel})
                      </span>
                    </div>

                    <div className="flex items-center gap-3">
                      {hasGrowth && (
                        <span
                          title={t('dashWeekPaceChangeHint')}
                          className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-bold ${
                            isPositive
                              ? 'bg-success/10 text-success'
                              : 'bg-destructive/10 text-destructive'
                          }`}
                        >
                          {isPositive ? (
                            <TrendingUp className="me-1 size-3" aria-hidden />
                          ) : (
                            <TrendingDown className="me-1 size-3" aria-hidden />
                          )}
                          {isPositive ? '+' : ''}
                          {week.growthVsPrevWeekPct}%
                        </span>
                      )}

                      <span className="font-mono text-sm font-semibold text-foreground">
                        {week.totalOrders.toLocaleString('en-US')}{' '}
                        <span className="font-sans text-xs font-normal text-muted-foreground">{t('dashOrdersUnit')}</span>
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 pt-1 text-xs text-muted-foreground">
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                      <ProgressFill
                        value={Math.min(100, Math.max(5, week.shareOfTotalPct))}
                        className="rounded-full bg-primary"
                      />
                    </div>
                    <span className="min-w-[45px] text-end font-semibold text-foreground">
                      {t('dashShareOfMonth', { pct: week.shareOfTotalPct })}
                    </span>
                  </div>

                  <div className="flex justify-between pt-0.5 text-xs text-muted-foreground">
                    <span>{t('dashWeekActiveDays', { count: week.activeDaysCount })}</span>
                    <span>{t('dashWeekDailyRate', { value: week.avgDailyOrders.toLocaleString('en-US') })}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="ds-section flex flex-col justify-between space-y-4 p-5 lg:col-span-5">
          <div>
            <div className="mb-4 flex items-center justify-between border-b border-border/40 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="rounded-xl bg-primary/10 p-2 text-primary">
                  <Crown className="size-5" aria-hidden />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-foreground">{t('dashBestDaysTitle')}</h2>
                  <p className="text-xs text-muted-foreground">{t('dashBestDaysSub')}</p>
                </div>
              </div>
            </div>

            <div className="space-y-2.5">
              <h3 className="flex items-center gap-1.5 text-xs font-bold text-muted-foreground">
                <CalendarCheck className="size-3.5" aria-hidden />
                {t('dashTop3Days')}
              </h3>

              {bestDaysData.topPeakDays.map((peak, idx) => (
                <div
                  key={peak.date}
                  className={`flex items-center justify-between rounded-xl border p-3.5 transition-colors ${
                    idx === 0
                      ? 'border-primary/30 bg-primary/5'
                      : 'border-border/40 bg-muted/25 hover:bg-muted/45'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`flex size-6 items-center justify-center rounded-full text-xs ${getRankBadgeStyle(idx)}`}
                    >
                      {idx + 1}
                    </span>
                    <div>
                      <p className="text-sm font-bold text-foreground">
                        {formatLocalizedWeekday(peak.date, language, peak.dayName)} - {peak.date}
                      </p>
                      {idx === 0 && (
                        <span className="mt-0.5 inline-block text-xs font-semibold text-primary">
                          {t('dashRecordNumberOne')}
                        </span>
                      )}
                    </div>
                  </div>

                  <span className="font-mono text-sm font-semibold text-foreground">
                    {peak.orders.toLocaleString('en-US')}{' '}
                    <span className="font-sans text-xs font-normal text-muted-foreground">{t('dashOrdersUnit')}</span>
                  </span>
                </div>
              ))}
            </div>
          </div>

          {totalActiveDaysCount > 0 && (
            <div className="border-t border-border/40 pt-3">
              <Button
                variant="outline"
                className="flex h-10 w-full items-center justify-between gap-2 border-primary/30 bg-primary/5 text-foreground transition-colors hover:border-primary/60 hover:bg-primary/10"
                onClick={() => setIsModalOpen(true)}
              >
                <div className="flex items-center gap-2 text-sm font-bold">
                  <ListOrdered className="size-4 text-primary" aria-hidden />
                  <span>{t('dashShowAllDays', { count: totalActiveDaysCount })}</span>
                </div>
                <ChevronRight className="size-4 text-muted-foreground rtl:rotate-180" aria-hidden />
              </Button>
            </div>
          )}
        </section>
      </div>

      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent className="flex max-h-[85vh] max-w-2xl flex-col overflow-hidden p-6">
          <DialogHeader className="border-b border-border/40 pb-3 text-start">
            <DialogTitle className="flex items-center gap-2 text-lg font-bold">
              <Crown className="size-5 text-primary" aria-hidden />
              {t('dashAllDaysTitle')}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {t('dashAllDaysSub', { count: totalActiveDaysCount })}
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 space-y-2.5 overflow-y-auto py-3 pe-1">
            {bestDaysData.allSortedDays.map((dayItem, idx) => {
              const peakOrders = topPeakDay?.orders ?? 1;
              const pctOfPeak = Math.round((dayItem.orders / peakOrders) * 100);

              return (
                <div
                  key={dayItem.date}
                  className={`space-y-2 rounded-xl border p-3 transition-colors ${
                    idx === 0
                      ? 'border-primary/30 bg-primary/5'
                      : 'border-border/30 bg-muted/30 hover:bg-muted/60'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <span
                        className={`flex size-7 items-center justify-center rounded-full text-xs ${getRankBadgeStyle(idx)}`}
                      >
                        #{idx + 1}
                      </span>
                      <div>
                        <span className="text-sm font-bold text-foreground">
                          {formatLocalizedWeekday(dayItem.date, language, dayItem.dayName)}
                        </span>
                        <span className="mx-1.5 text-xs text-muted-foreground">•</span>
                        <span className="me-2 text-xs font-semibold text-muted-foreground">
                          {dayItem.date}
                        </span>
                        {idx === 0 && (
                          <span className="me-2 rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground">
                            {t('dashRecord')}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-sm font-semibold text-foreground">
                        {dayItem.orders.toLocaleString('en-US')}
                      </span>
                      <span className="text-xs text-muted-foreground">{t('dashOrdersUnit')}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 pt-0.5 text-xs text-muted-foreground">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted/80">
                      <ProgressFill
                        value={Math.max(4, pctOfPeak)}
                        className={`rounded-full ${idx === 0 ? 'bg-primary' : 'bg-primary/60'}`}
                      />
                    </div>
                    <span className="min-w-[65px] text-end font-semibold text-muted-foreground">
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
