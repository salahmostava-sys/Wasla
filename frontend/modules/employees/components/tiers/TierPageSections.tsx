import { AlertTriangle, Car, Hash, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@shared/components/ui/button';
import { TableStatusPanel } from '@shared/components/ui/table-status-panel';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@shared/components/ui/alert-dialog';
import {
  countUnassignedOrUnusedTierNumbers,
  findAbscondedDeliveredTierIds,
  findNextRenewalSummary,
} from '@modules/employees/lib/tierInventory';
import { todayISO, uiLocale } from '@shared/lib/formatters';
import {
  STATUS_DELIVERED,
  type AbscondedTierAlert,
  type Employee,
  type TierRow,
} from '@modules/employees/types/tier.types';

export function formatRenewalDateLabel(isoDate: string, language: string): string {
  const parsed = new Date(`${isoDate}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString(uiLocale(language), {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function TierEmptyState({
  hasActiveFilters,
  onResetFilters,
}: Readonly<{ hasActiveFilters: boolean; onResetFilters: () => void }>) {
  const { t } = useTranslation();
  if (hasActiveFilters) {
    return (
      <TableStatusPanel
        status="empty"
        title={t('communicationsNoMatches')}
        description={t('communicationsNoMatchesHint')}
        actionLabel={t('communicationsClearFilters')}
        onAction={onResetFilters}
        className="min-h-[min(42vh,22rem)]"
      />
    );
  }

  return (
    <TableStatusPanel
      status="empty"
      title={t('communicationsEmpty')}
      description={t('communicationsEmptyHint')}
      className="min-h-[min(42vh,22rem)]"
    />
  );
}

interface TierStatCardItem {
  key: string;
  label: string;
  value: string;
  subtitle: string;
  valueClass: string;
  activeRing: string;
  interactive: boolean;
  active: boolean;
  pressed: boolean;
}

function nextTierStatusFilter(current: string, target: string): string {
  if (target === 'all') return 'all';
  return current === target ? 'all' : target;
}

function TierStatCard({
  card,
  onSelect,
}: Readonly<{ card: TierStatCardItem; onSelect: (key: string) => void }>) {
  const ringClass = card.active && card.key !== 'all' ? card.activeRing : '';
  const baseClasses = `rounded-2xl border border-border bg-card p-4 text-start shadow-sm transition-colors sm:p-5 ${ringClass}`;
  const content = (
    <>
      <span className="block text-xs font-medium text-muted-foreground sm:text-sm">{card.label}</span>
      <span className={`kpi-value mt-1.5 block text-2xl font-extrabold leading-tight sm:text-[26px] ${card.valueClass}`}>
        {card.value}
      </span>
      <span className="mt-1 block text-xs leading-5 text-muted-foreground">{card.subtitle}</span>
    </>
  );

  if (!card.interactive) {
    return <div className={`${baseClasses} min-w-0`}>{content}</div>;
  }

  return (
    <Button
      type="button"
      variant="ghost"
      aria-pressed={card.pressed}
      onClick={() => onSelect(card.key)}
      className={`${baseClasses} flex h-auto w-full min-w-0 flex-col items-start justify-start gap-0 whitespace-normal font-normal leading-normal hover:border-border-strong hover:bg-card hover:text-foreground`}
    >
      {content}
    </Button>
  );
}

interface TierStatsProps {
  tiers: TierRow[];
  employees?: Employee[];
  visibleCount?: number;
  hasActiveFilters?: boolean;
  statusFilter?: string;
  onStatusFilterChange?: (status: string) => void;
  referenceDate?: Date;
}

type TranslateFn = ReturnType<typeof useTranslation>['t'];

function buildTotalCard(params: Readonly<{
  t: TranslateFn;
  totalCount: number;
  unassignedCount: number;
  hasActiveFilters: boolean;
  visibleCount?: number;
  canFilter: boolean;
  statusFilter: string;
}>): TierStatCardItem {
  const { t, totalCount, unassignedCount, hasActiveFilters, visibleCount, canFilter, statusFilter } = params;
  const subtitle = hasActiveFilters && visibleCount !== undefined
    ? t('communicationsVisibleCount', {
      visible: visibleCount.toLocaleString('en-US'),
      total: totalCount.toLocaleString('en-US'),
    })
    : t('communicationsUnassignedCount', { count: unassignedCount });

  return {
    key: 'all',
    label: t('communicationsTotal'),
    value: totalCount.toLocaleString('en-US'),
    subtitle,
    valueClass: 'text-foreground',
    activeRing: 'border-primary/50 ring-2 ring-primary/20',
    interactive: canFilter,
    active: statusFilter === 'all' && !hasActiveFilters,
    pressed: statusFilter === 'all',
  };
}

function buildAbscondedCard(params: Readonly<{
  t: TranslateFn;
  abscondedCount: number;
  canFilter: boolean;
  statusFilter: string;
}>): TierStatCardItem {
  const { t, abscondedCount, canFilter, statusFilter } = params;
  const hasAbsconded = abscondedCount > 0;
  return {
    key: 'absconded',
    label: t('communicationsForAbsconded'),
    value: abscondedCount.toLocaleString('en-US'),
    subtitle: hasAbsconded
      ? t('communicationsAbscondedImmediateHint')
      : t('communicationsAbscondedNoneHint'),
    valueClass: hasAbsconded ? 'text-destructive' : 'text-foreground',
    activeRing: 'border-destructive/50 ring-2 ring-destructive/20',
    interactive: canFilter && (hasAbsconded || statusFilter === 'absconded'),
    active: statusFilter === 'absconded',
    pressed: statusFilter === 'absconded',
  };
}

function buildRenewalCard(
  t: TranslateFn,
  nextRenewal: ReturnType<typeof findNextRenewalSummary>,
  language: string,
): TierStatCardItem {
  return {
    key: 'renewal',
    label: t('communicationsNextRenewal'),
    value: nextRenewal ? formatRenewalDateLabel(nextRenewal.date, language) : '—',
    subtitle: nextRenewal
      ? t('communicationsNextRenewalHint', { count: nextRenewal.count })
      : t('communicationsNoRenewalHint'),
    valueClass: 'text-foreground',
    activeRing: '',
    interactive: false,
    active: false,
    pressed: false,
  };
}

export function TierStats({
  tiers,
  employees = [],
  visibleCount,
  hasActiveFilters = false,
  statusFilter = 'all',
  onStatusFilterChange,
  referenceDate,
}: Readonly<TierStatsProps>) {
  const { t, i18n } = useTranslation();
  const today = referenceDate ? referenceDate.toISOString().slice(0, 10) : todayISO();
  const deliveredCount = tiers.filter((tier) => tier.delivery_status === STATUS_DELIVERED).length;
  const unassignedCount = countUnassignedOrUnusedTierNumbers(tiers);
  const abscondedCount = findAbscondedDeliveredTierIds(tiers, employees).size;
  const nextRenewal = findNextRenewalSummary(tiers, today);
  const canFilter = Boolean(onStatusFilterChange);
  const cards: TierStatCardItem[] = [
    buildTotalCard({
      t,
      totalCount: tiers.length,
      unassignedCount,
      hasActiveFilters,
      visibleCount,
      canFilter,
      statusFilter,
    }),
    {
      key: STATUS_DELIVERED,
      label: t('communicationsDelivered'),
      value: deliveredCount.toLocaleString('en-US'),
      subtitle: t('communicationsDeliveredHint'),
      valueClass: 'text-foreground',
      activeRing: 'border-primary/50 ring-2 ring-primary/20',
      interactive: canFilter,
      active: statusFilter === STATUS_DELIVERED,
      pressed: statusFilter === STATUS_DELIVERED,
    },
    buildAbscondedCard({ t, abscondedCount, canFilter, statusFilter }),
    buildRenewalCard(t, nextRenewal, i18n.language),
  ];

  const handleSelect = (target: string) => {
    if (!onStatusFilterChange) return;
    onStatusFilterChange(nextTierStatusFilter(statusFilter, target));
  };

  return (
    <section
      className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4"
      aria-label={t('communicationsStatsLabel')}
    >
      {cards.map((card) => (
        <TierStatCard key={card.key} card={card} onSelect={handleSelect} />
      ))}
    </section>
  );
}

export function AbscondedTierBanner({
  count,
  nextRenewalDate,
  onReview,
  onDismiss,
}: Readonly<{
  count: number;
  nextRenewalDate?: string | null;
  onReview?: () => void;
  onDismiss?: () => void;
}>) {
  const { t, i18n } = useTranslation();
  const formattedRenewal = nextRenewalDate ? formatRenewalDateLabel(nextRenewalDate, i18n.language) : null;
  const message = formattedRenewal
    ? t('communicationsAbscondedRenewalWarning', { count, date: formattedRenewal })
    : t('communicationsAbscondedImmediateWarning', { count });

  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-warning/35 bg-warning/10 px-4 py-2.5 text-warning"
    >
      <p className="min-w-0 flex-1 text-xs font-medium leading-5 sm:text-sm">
        {message}
      </p>
      <AbscondedTierBannerActions onReview={onReview} onDismiss={onDismiss} />
    </div>
  );
}

function AbscondedTierBannerActions({
  onReview,
  onDismiss,
}: Readonly<{
  onReview?: () => void;
  onDismiss?: () => void;
}>) {
  const { t } = useTranslation();
  if (!onReview && !onDismiss) return null;

  return (
    <div className="flex shrink-0 items-center gap-1.5">
      {onReview && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={onReview}
          className="h-7 border-warning/40 bg-card/80 px-2.5 text-xs font-semibold text-foreground hover:bg-card"
        >
          {t('communicationsReview')}
        </Button>
      )}
      {onDismiss && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={onDismiss}
          className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
        >
          {t('communicationsLater')}
        </Button>
      )}
    </div>
  );
}

export function AbscondedTierReviewDialog({
  open,
  alerts,
  canEdit,
  updating,
  onCancel,
  onConfirm,
}: Readonly<{
  open: boolean;
  alerts: AbscondedTierAlert[];
  canEdit: boolean;
  updating: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}>) {
  const { t } = useTranslation();
  const simCount = alerts.reduce((sum, alert) => sum + alert.tierIds.length, 0);
  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && onCancel()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2 text-destructive">
            <AlertTriangle size={18} aria-hidden /> {t('communicationsAbscondedTitle')}
          </AlertDialogTitle>
          {/* asChild: the body holds a list and paragraphs, which is invalid inside the default <p>. */}
          <AlertDialogDescription asChild>
            <div className="space-y-2 text-sm leading-relaxed">
              <p>{t('communicationsAbscondedBanner', { count: alerts.length })}</p>
              <ul className="max-h-64 space-y-2 overflow-y-auto">
                {alerts.map((alert) => (
                  <li key={alert.employeeId} className="space-y-1 rounded-lg bg-muted p-3 text-foreground">
                    <p className="font-semibold">{alert.name}</p>
                    <p className="flex items-center gap-1.5">
                      <Hash size={13} aria-hidden /> {t('communicationsSimNumber')}: <span className="font-mono font-semibold">{alert.simNumber}</span>
                    </p>
                    <p className="flex items-center gap-1.5">
                      <Car size={13} aria-hidden /> {t('communicationsLastVehicle')}: <span className="font-semibold">{alert.vehiclePlate}</span>
                    </p>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">{t('communicationsAbscondedQuestion')} ({simCount})</p>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={onCancel}>{t('communicationsLater')}</AlertDialogCancel>
          <AlertDialogAction
            onClick={onConfirm}
            disabled={!canEdit || updating}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90 disabled:opacity-50"
          >
            {updating && <Loader2 size={14} className="me-1 animate-spin" aria-hidden />}
            {t('communicationsConfirmChange')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
