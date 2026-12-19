import { useMemo, useState } from 'react';
import {
  CalendarDays,
  CalendarCheck,
  Crown,
  TrendingUp,
  TrendingDown,
  ListOrdered,
  ChevronRight,
  type LucideIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { withLiteralLanguage } from '@app/i18n/literals';
import { uiLocale } from '@shared/lib/formatters';
import {
  computeBestDaysAnalytics,
  computeWeeklyBreakdown,
  type PeakDayItem,
  type WeeklyBreakdownItem,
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

function WeekGrowthBadge({ growthPct }: Readonly<{ growthPct: number }>) {
  const { t } = useTranslation();
  const isPositive = growthPct >= 0;
  const Icon = isPositive ? TrendingUp : TrendingDown;
  const toneClass = isPositive
    ? 'bg-success/10 text-success'
    : 'bg-destructive/10 text-destructive';

  return (
    <span
      title={t('dashWeekPaceChangeHint')}
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-bold ${toneClass}`}
    >
      <Icon className="me-1 size-3" aria-hidden />
      {isPositive ? '+' : ''}
      {growthPct}%
    </span>
  );
}

function SectionTitle({ icon: Icon, title, subtitle }: Readonly<{
  icon: LucideIcon;
  title: string;
  subtitle: string;
}>) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="rounded-xl bg-primary/10 p-2 text-primary">
        <Icon className="size-5" aria-hidden />
      </div>
      <div>
        <h2 className="text-sm font-bold text-foreground">{title}</h2>
        <p className="text-xs text-muted-foreground">{subtitle}</p>
      </div>
    </div>
  );
}

function OrdersCount({ orders }: Readonly<{ orders: number }>) {
  const { t } = useTranslation();
  return (
    <span className="font-mono text-sm font-semibold text-foreground">
      {orders.toLocaleString('en-US')}{' '}
      <span className="font-sans text-xs font-normal text-muted-foreground">{t('dashOrdersUnit')}</span>
    </span>
  );
}

function WeekRowHeader({ week }: Readonly<{ week: WeeklyBreakdownItem }>) {
  const { t } = useTranslation();
  const rangeLabel = week.weekNumber === 5 ? t('dashWeek5Range') : week.dayRangeLabel;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2">
        <span className="rounded-md bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
          W{week.weekNumber}
        </span>
        <span className="text-sm font-bold text-foreground">{week.label}</span>
        <span className="text-xs text-muted-foreground">({rangeLabel})</span>
      </div>

      <div className="flex items-center gap-3">
        {week.growthVsPrevWeekPct !== null && (
          <WeekGrowthBadge growthPct={week.growthVsPrevWeekPct} />
        )}
        <OrdersCount orders={week.totalOrders} />
      </div>
    </div>
  );
}

function WeekComparisonRow({ week }: Readonly<{ week: WeeklyBreakdownItem }>) {
  const { t } = useTranslation();

  return (
    <div className="space-y-2 rounded-xl border border-border/40 bg-muted/25 p-3.5 transition-colors hover:bg-muted/45">
      <WeekRowHeader week={week} />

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
}

function WeeklyComparisonSection({ weeklyData }: Readonly<{ weeklyData: WeeklyBreakdownItem[] }>) {
  const { t } = useTranslation();
  return (
    <section className="ds-section space-y-4 p-5 lg:col-span-7">
      <div className="flex items-center justify-between border-b border-border/40 pb-3">
        <SectionTitle icon={CalendarDays} title={t('dashWeeksCompareTitle')} subtitle={t('dashWeeksCompareSub')} />
        <span className="rounded-full bg-secondary px-2.5 py-1 text-xs font-medium text-secondary-foreground">
          {t('dashWeeksCount', { count: weeklyData.length })}
        </span>
      </div>

      <div className="space-y-3">
        {weeklyData.map((week) => (
          <WeekComparisonRow key={week.weekNumber} week={week} />
        ))}
      </div>
    </section>
  );
}

function BestDaysSection({
  topPeakDays,
  totalActiveDaysCount,
  language,
  onOpenAllDays,
}: Readonly<{
  topPeakDays: PeakDayItem[];
  totalActiveDaysCount: number;
  language: string;
  onOpenAllDays: () => void;
}>) {
  const { t } = useTranslation();

  return (
    <section className="ds-section flex flex-col justify-between space-y-4 p-5 lg:col-span-5">
      <div>
        <div className="mb-4 flex items-center justify-between border-b border-border/40 pb-3">
          <SectionTitle icon={Crown} title={t('dashBestDaysTitle')} subtitle={t('dashBestDaysSub')} />
        </div>

        <TopPeakDaysList topPeakDays={topPeakDays} language={language} />
      </div>

      {totalActiveDaysCount > 0 && (
        <ShowAllDaysButton count={totalActiveDaysCount} onClick={onOpenAllDays} />
      )}
    </section>
  );
}

function TopPeakDaysList({ topPeakDays, language }: Readonly<{ topPeakDays: PeakDayItem[]; language: string }>) {
  const { t } = useTranslation();
  return (
    <div className="space-y-2.5">
      <h3 className="flex items-center gap-1.5 text-xs font-bold text-muted-foreground">
        <CalendarCheck className="size-3.5" aria-hidden />
        {t('dashTop3Days')}
      </h3>

      {topPeakDays.map((peak, idx) => (
        <TopPeakDayRow key={peak.date} peak={peak} rankIndex={idx} language={language} />
      ))}
    </div>
  );
}

function TopPeakDayRow({
  peak,
  rankIndex,
  language,
}: Readonly<{
  peak: PeakDayItem;
  rankIndex: number;
  language: string;
}>) {
  const { t } = useTranslation();
  const isTop = rankIndex === 0;
  const rowTone = isTop
    ? 'border-primary/30 bg-primary/5'
    : 'border-border/40 bg-muted/25 hover:bg-muted/45';

  return (
    <div className={`flex items-center justify-between rounded-xl border p-3.5 transition-colors ${rowTone}`}>
      <div className="flex items-center gap-3">
        <span className={`flex size-6 items-center justify-center rounded-full text-xs ${getRankBadgeStyle(rankIndex)}`}>
          {rankIndex + 1}
        </span>
        <div>
          <p className="text-sm font-bold text-foreground">
            {formatLocalizedWeekday(peak.date, language, peak.dayName)} - {peak.date}
          </p>
          {isTop && (
            <span className="mt-0.5 inline-block text-xs font-semibold text-primary">
              {t('dashRecordNumberOne')}
            </span>
          )}
        </div>
      </div>

      <OrdersCount orders={peak.orders} />
    </div>
  );
}

function ShowAllDaysButton({ count, onClick }: Readonly<{ count: number; onClick: () => void }>) {
  const { t } = useTranslation();
  return (
    <div className="border-t border-border/40 pt-3">
      <Button
        variant="outline"
        className="flex h-10 w-full items-center justify-between gap-2 border-primary/30 bg-primary/5 text-foreground transition-colors hover:border-primary/60 hover:bg-primary/10"
        onClick={onClick}
      >
        <div className="flex items-center gap-2 text-sm font-bold">
          <ListOrdered className="size-4 text-primary" aria-hidden />
          <span>{t('dashShowAllDays', { count })}</span>
        </div>
        <ChevronRight className="size-4 text-muted-foreground rtl:rotate-180" aria-hidden />
      </Button>
    </div>
  );
}

function RankingRowHeader({
  dayItem,
  rankIndex,
  language,
}: Readonly<{
  dayItem: PeakDayItem;
  rankIndex: number;
  language: string;
}>) {
  const { t } = useTranslation();
  const isTop = rankIndex === 0;

  return (
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-3">
        <span className={`flex size-7 items-center justify-center rounded-full text-xs ${getRankBadgeStyle(rankIndex)}`}>
          #{rankIndex + 1}
        </span>
        <div>
          <span className="text-sm font-bold text-foreground">
            {formatLocalizedWeekday(dayItem.date, language, dayItem.dayName)}
          </span>
          <span className="mx-1.5 text-xs text-muted-foreground">•</span>
          <span className="me-2 text-xs font-semibold text-muted-foreground">
            {dayItem.date}
          </span>
          {isTop && (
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
  );
}

function AllDaysRankingRow({
  dayItem,
  rankIndex,
  peakOrders,
  language,
}: Readonly<{
  dayItem: PeakDayItem;
  rankIndex: number;
  peakOrders: number;
  language: string;
}>) {
  const { t } = useTranslation();
  const isTop = rankIndex === 0;
  const pctOfPeak = Math.round((dayItem.orders / peakOrders) * 100);
  const rowTone = isTop
    ? 'border-primary/30 bg-primary/5'
    : 'border-border/30 bg-muted/30 hover:bg-muted/60';

  return (
    <div className={`space-y-2 rounded-xl border p-3 transition-colors ${rowTone}`}>
      <RankingRowHeader dayItem={dayItem} rankIndex={rankIndex} language={language} />

      <div className="flex items-center gap-3 pt-0.5 text-xs text-muted-foreground">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted/80">
          <ProgressFill
            value={Math.max(4, pctOfPeak)}
            className={`rounded-full ${isTop ? 'bg-primary' : 'bg-primary/60'}`}
          />
        </div>
        <span className="min-w-[65px] text-end font-semibold text-muted-foreground">
          {t('dashShareOfPeak', { pct: pctOfPeak })}
        </span>
      </div>
    </div>
  );
}

function AllDaysRankingDialog({
  open,
  onOpenChange,
  allSortedDays,
  language,
}: Readonly<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  allSortedDays: PeakDayItem[];
  language: string;
}>) {
  const { t } = useTranslation();
  const peakOrders = allSortedDays[0]?.orders ?? 1;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85vh] max-w-2xl flex-col overflow-hidden p-6">
        <DialogHeader className="border-b border-border/40 pb-3 text-start">
          <DialogTitle className="flex items-center gap-2 text-lg font-bold">
            <Crown className="size-5 text-primary" aria-hidden />
            {t('dashAllDaysTitle')}
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            {t('dashAllDaysSub', { count: allSortedDays.length })}
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 space-y-2.5 overflow-y-auto py-3 pe-1">
          {allSortedDays.map((dayItem, idx) => (
            <AllDaysRankingRow
              key={dayItem.date}
              dayItem={dayItem}
              rankIndex={idx}
              peakOrders={peakOrders}
              language={language}
            />
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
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

  return (
    <>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <WeeklyComparisonSection weeklyData={weeklyData} />
        <BestDaysSection
          topPeakDays={bestDaysData.topPeakDays}
          totalActiveDaysCount={bestDaysData.allSortedDays.length}
          language={language}
          onOpenAllDays={() => setIsModalOpen(true)}
        />
      </div>

      <AllDaysRankingDialog
        open={isModalOpen}
        onOpenChange={setIsModalOpen}
        allSortedDays={bestDaysData.allSortedDays}
        language={language}
      />
    </>
  );
}
