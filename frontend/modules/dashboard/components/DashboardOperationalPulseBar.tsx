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

const TILE_CLASS = 'summary-tone-card grid min-w-0 grid-cols-[auto_minmax(0,1fr)] content-start items-start gap-x-3 gap-y-2 px-4 py-3';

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
}>;

function PulseTile({ tone, icon, iconTone, label, children, aside }: PulseTileProps) {
  return (
    <div data-summary-tone={tone} data-summary-emphasis={tone === 'destructive' ? true : undefined} className={TILE_CLASS}>
      <div aria-hidden className={`grid size-9 place-items-center rounded-lg ${iconTone ?? 'bg-primary/10 text-primary'}`}>
        {icon}
      </div>
      <div className="min-w-0 self-center">
        <span className="block text-xs font-semibold leading-5 text-muted-foreground [overflow-wrap:anywhere]">{label}</span>
        {children}
      </div>
      {aside && <div className="col-start-2 min-w-0">{aside}</div>}
    </div>
  );
}

function PulseAside({ value, label }: Readonly<{ value: number; label: string }>) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 text-xs leading-5 text-muted-foreground">
      <bdi className="font-mono font-semibold text-foreground">{value.toLocaleString('en-US')}</bdi>
      <span>{label}</span>
    </div>
  );
}

type RiderTileProps = Readonly<{ rider: Summary['topPerformerToday']; onRiderClick?: (riderId: string) => void }>;

function TodayStarTile({ rider, onRiderClick }: RiderTileProps) {
  const { t } = useTranslation();
  return (
    <PulseTile
      tone="primary"
      icon={<Flame size={18} />}
      label={t('dashPulseStarToday')}
      aside={rider ? <PulseAside value={rider.totalOrders} label={t('dashPulseOrdersToday')} /> : null}
    >
      {rider ? <PulseRiderName rider={rider} onRiderClick={onRiderClick} /> : (
        <span className="text-xs text-muted-foreground">{t('dashPulseAwaitingToday')}</span>
      )}
    </PulseTile>
  );
}

function MonthLeaderTile({ rider, onRiderClick }: RiderTileProps) {
  const { t } = useTranslation();
  return (
    <PulseTile
      tone="primary"
      icon={<Award size={18} />}
      label={t('dashPulseMonthLeader')}
      aside={rider ? <PulseAside value={rider.totalOrders} label={t('dashPulseTotalOrders')} /> : null}
    >
      {rider ? <PulseRiderName rider={rider} onRiderClick={onRiderClick} /> : (
        <span className="text-xs text-muted-foreground">{t('dashPulseRankPending')}</span>
      )}
    </PulseTile>
  );
}

function PulseRiderName({ rider, onRiderClick }: Readonly<{ rider: Rider; onRiderClick?: (riderId: string) => void }>) {
  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={() => onRiderClick?.(rider.employeeId)}
      className="h-auto max-w-full justify-start whitespace-normal p-0 text-start text-[13px] font-semibold leading-5 text-foreground hover:text-primary"
    >
      <span className="min-w-0 [overflow-wrap:anywhere]" dir="auto">{rider.employeeName}</span>
    </Button>
  );
}

function GrowthFigure({ pct }: Readonly<{ pct: number }>) {
  const positive = pct >= 0;
  return (
    <bdi className={`font-mono font-semibold ${positive ? 'text-success' : 'text-destructive'}`}>
      {positive ? '+' : ''}{pct.toFixed(1)}%
    </bdi>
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
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs leading-5 text-muted-foreground">
        <span className="inline-flex items-baseline gap-1"><GrowthFigure pct={monthPct} />{t('dashPulseMonthly')}</span>
        <span className="inline-flex items-baseline gap-1"><GrowthFigure pct={growthOf(week)} />{t('dashPulseWeekly')}</span>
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
        <div className="text-start">
          <span className="text-xs font-bold px-2 py-0.5 rounded-lg bg-primary/10 text-primary font-mono">
            {t('dashPulseActivePct', { pct: participationPct })}
          </span>
        </div>
      )}
    >
      <div className="flex flex-wrap items-baseline gap-x-1.5 text-xs leading-5">
        <span className="font-semibold text-foreground font-mono">{activeRiders}</span>
        <span className="text-xs text-muted-foreground">{t('dashPulseOfRiders', { count: activeEmployees })}</span>
      </div>
    </PulseTile>
  );
}
