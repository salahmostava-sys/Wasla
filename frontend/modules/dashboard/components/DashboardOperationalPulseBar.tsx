import type { ReactNode } from 'react';
import { Award, Flame, TrendingUp, TrendingDown, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { PerformanceDashboardResponse } from '@services/performanceService';
import { Button } from '@shared/components/ui/button';

interface Props {
  readonly summary: PerformanceDashboardResponse['summary'];
  readonly comparison: PerformanceDashboardResponse['comparison'];
  readonly onRiderClick?: (riderId: string) => void;
}

type Summary = PerformanceDashboardResponse['summary'];
/** Month and week comparisons carry different extras; the tile only reads the growth. */
type GrowthPeriod = Pick<NonNullable<PerformanceDashboardResponse['comparison']['week']>, 'growthPct'> | null | undefined;
type Rider = NonNullable<Summary['topPerformerToday']>;

const TILE_CLASS = 'summary-tone-card bg-card p-3.5 rounded-lg border border-border/40 hover:border-border/80 transition-colors flex items-center justify-between gap-3';

const growthOf = (period: GrowthPeriod) => period?.growthPct ?? 0;

/**
 * Four pulse tiles. Colour follows meaning, not position (DESIGN.md §2/§8): the
 * three informational tiles share the primary tone, and only the growth tile —
 * which reports a positive or negative delta — switches to success / destructive.
 */
export function DashboardOperationalPulseBar({ summary, comparison, onRiderClick }: Props) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-4 gap-3">
      <TodayStarTile rider={summary.topPerformerToday} onRiderClick={onRiderClick} />
      <MonthLeaderTile rider={summary.topPerformerMonth} onRiderClick={onRiderClick} />
      <GrowthTile month={comparison.month} week={comparison.week} />
      <FleetTile activeRiders={summary.activeRiders} activeEmployees={summary.activeEmployees} />
    </div>
  );
}

type PulseTileProps = Readonly<{
  tone: 'primary' | 'success' | 'destructive';
  icon: ReactNode;
  /** Icon chip colours; the primary tint unless the tile reports a delta. */
  iconTone?: string;
  label: string;
  children: ReactNode;
  aside?: ReactNode;
  /** The rider tiles carry the `group` hover hook. */
  group?: boolean;
  /** Let the text column take the free width (the long-name tile). */
  grow?: boolean;
}>;

function PulseTile({ tone, icon, iconTone, label, children, aside, group, grow }: PulseTileProps) {
  const growClass = grow ? ' flex-1' : '';
  return (
    <div data-summary-tone={tone} className={group ? `${TILE_CLASS} group` : TILE_CLASS}>
      <div className={`flex items-center gap-3 min-w-0${growClass}`}>
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${iconTone ?? 'bg-primary/10 text-primary'}`}>
          {icon}
        </div>
        <div className={`min-w-0${growClass}`}>
          <span className="text-xs font-semibold text-muted-foreground block">{label}</span>
          {children}
        </div>
      </div>
      {aside}
    </div>
  );
}

function PulseAside({ value, label }: Readonly<{ value: ReactNode; label: string }>) {
  return (
    <div className="text-end shrink-0">
      <span className="text-base font-semibold text-foreground font-mono">{value}</span>
      <span className="text-xs text-muted-foreground block">{label}</span>
    </div>
  );
}

type RiderTileProps = Readonly<{ rider: Summary['topPerformerToday']; onRiderClick?: (riderId: string) => void }>;

function TodayStarTile({ rider, onRiderClick }: RiderTileProps) {
  const { t } = useTranslation();
  return (
    <PulseTile
      tone="primary"
      group
      grow
      icon={<Flame className="w-5 h-5" />}
      label={t('dashPulseStarToday')}
      aside={rider ? <PulseAside value={rider.totalOrders} label={t('dashPulseOrdersToday')} /> : null}
    >
      {rider ? (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => onRiderClick?.(rider.employeeId)}
          // A Button is inline-flex and sizes to its content, so `truncate` on it never
          // engaged: long names ran over the order count. Cap the button at its column
          // and truncate the text inside it instead.
          className="h-auto max-w-full p-0 text-sm font-bold text-foreground hover:text-primary transition-colors text-start justify-start"
          title={rider.employeeName}
        >
          <span className="block min-w-0 truncate">{rider.employeeName}</span>
        </Button>
      ) : (
        <span className="text-sm font-medium text-muted-foreground">{t('dashPulseAwaitingToday')}</span>
      )}
    </PulseTile>
  );
}

function MonthLeaderTile({ rider, onRiderClick }: RiderTileProps) {
  const { t } = useTranslation();
  return (
    <PulseTile
      tone="primary"
      group
      icon={<Award className="w-5 h-5" />}
      label={t('dashPulseMonthLeader')}
      aside={rider ? <PulseAside value={rider.totalOrders.toLocaleString('en-US')} label={t('dashPulseTotalOrders')} /> : null}
    >
      {rider ? <MonthLeaderName rider={rider} onRiderClick={onRiderClick} /> : (
        <span className="text-sm font-medium text-muted-foreground">{t('dashPulseRankPending')}</span>
      )}
    </PulseTile>
  );
}

function MonthLeaderName({ rider, onRiderClick }: Readonly<{ rider: Rider; onRiderClick?: (riderId: string) => void }>) {
  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={() => onRiderClick?.(rider.employeeId)}
      className="h-auto p-0 text-sm font-bold text-foreground truncate hover:text-primary transition-colors block text-start justify-start"
    >
      {rider.employeeName}
    </Button>
  );
}

function GrowthFigure({ pct, className }: Readonly<{ pct: number; className: string }>) {
  const positive = pct >= 0;
  return (
    <span className={`${className} font-mono ${positive ? 'text-success' : 'text-destructive'}`}>
      {positive ? '+' : ''}{pct.toFixed(1)}%
    </span>
  );
}

function GrowthTile({ month, week }: Readonly<{ month: GrowthPeriod; week: GrowthPeriod }>) {
  const { t } = useTranslation();
  const monthPct = growthOf(month);
  const positive = monthPct >= 0;
  return (
    <PulseTile
      tone={positive ? 'success' : 'destructive'}
      iconTone={positive ? 'bg-success/10 text-success' : 'bg-destructive/10 text-destructive'}
      icon={positive ? <TrendingUp className="w-5 h-5" /> : <TrendingDown className="w-5 h-5" />}
      label={t('dashPulseGrowthMomentum')}
    >
      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
        <GrowthFigure pct={monthPct} className="text-sm font-semibold" />
        <span className="text-xs text-muted-foreground">{t('dashPulseMonthly')}</span>
        <span className="text-border" aria-hidden>|</span>
        <GrowthFigure pct={growthOf(week)} className="text-xs font-bold" />
        <span className="text-xs text-muted-foreground">{t('dashPulseWeekly')}</span>
      </div>
    </PulseTile>
  );
}

function FleetTile({ activeRiders, activeEmployees }: Readonly<{ activeRiders: number; activeEmployees: number }>) {
  const { t } = useTranslation();
  const participationPct = activeEmployees > 0 ? Math.round((activeRiders / activeEmployees) * 100) : 0;
  return (
    <PulseTile
      tone="primary"
      icon={<Users className="w-5 h-5" />}
      label={t('dashPulseActiveFleet')}
      aside={(
        <div className="text-end shrink-0">
          <span className="text-xs font-bold px-2 py-0.5 rounded-lg bg-primary/10 text-primary font-mono">
            {t('dashPulseActivePct', { pct: participationPct })}
          </span>
        </div>
      )}
    >
      <div className="flex items-center gap-1.5 mt-0.5">
        <span className="text-sm font-semibold text-foreground font-mono">{activeRiders}</span>
        <span className="text-xs text-muted-foreground">{t('dashPulseOfRiders', { count: activeEmployees })}</span>
      </div>
    </PulseTile>
  );
}
