/**
 * PerformanceDetailedTable — Sortable, filterable table showing all riders
 * with scores, growth indicators, and consistency bars.
 */

import { useDeferredValue, useState, useMemo } from 'react';
import { Search, ArrowUp, ArrowDown, X, User, BarChart2, FileText } from 'lucide-react';
import {
  type RiderPerformanceProfile,
  type PerformanceTier,
  type TrendDirection,
} from '@modules/dashboard/lib/performanceEngine';
import { ScoreRing } from './PerformanceScoreBadge';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { isStringValue, usePersistentState } from '@shared/hooks/usePersistentState';
import { OverflowMenu } from '@shared/components/ui/overflow-menu';
import { ProgressFill } from '@shared/components/ui/progress-indicators';
import { useTranslation } from 'react-i18next';
import { localizedCityLabel } from '@modules/employees/lib/employeeCity';

interface PerformanceDetailedTableProps {
  riders: RiderPerformanceProfile[];
  onRiderClick?: (employeeId: string) => void;
}

type SortKey = 'rank' | 'employeeName' | 'totalOrders' | 'avgOrdersPerDay' | 'performanceScore' | 'growthPct' | 'consistencyRatio';
type SortDir = 'asc' | 'desc';
type TierFilter = PerformanceTier | 'all';

const isTierFilter = (value: unknown): value is TierFilter =>
  value === 'all' || value === 'excellent' || value === 'good' || value === 'average' || value === 'weak';

function ConsistencyBar({ ratio }: Readonly<{ ratio: number }>) {
  const pct = Math.min(100, Math.round(ratio * 100));
  const color = (() => {
    if (pct >= 70) return 'bg-success';
    if (pct >= 50) return 'bg-warning';
    return 'bg-destructive';
  })();
  return (
    <div className="flex items-center gap-2">
      <div className="w-16 h-1.5 bg-muted rounded-full overflow-hidden">
        <ProgressFill value={pct} className={`rounded-full ${color}`} />
      </div>
      <span className="text-xs font-medium text-muted-foreground">{pct}%</span>
    </div>
  );
}

function GrowthBadge({ pct, direction }: Readonly<{ pct?: number | null; direction?: TrendDirection }>) {
  const safePct = typeof pct === 'number' && Number.isFinite(pct) ? pct : 0;
  const isUp = direction === '↑' || safePct > 0;
  const isDown = direction === '↓' || safePct < 0;
  const color = (() => {
    if (isUp) return 'text-success';
    if (isDown) return 'text-destructive';
    return 'text-muted-foreground';
  })();
  const sign = safePct > 0 ? '+' : '';
  const Icon = (() => {
    if (isUp) return ArrowUp;
    if (isDown) return ArrowDown;
    return null;
  })();

  return (
    <span className={`flex items-center gap-0.5 text-xs font-bold ${color}`}>
      {Icon && <Icon size={12} />}
      {sign}{safePct.toFixed(1)}%
    </span>
  );
}

function SortIcon({ colKey, sortKey, sortDir }: Readonly<{ colKey: SortKey; sortKey: SortKey; sortDir: SortDir }>) {
  if (sortKey !== colKey) return <span className="size-3" aria-hidden />;
  return sortDir === 'asc' ? (
    <ArrowUp size={12} className="text-foreground" />
  ) : (
    <ArrowDown size={12} className="text-foreground" />
  );
}

export function PerformanceDetailedTable({
  riders,
  onRiderClick,
}: Readonly<PerformanceDetailedTableProps>) {
  const { t, i18n } = useTranslation();
  const [search, setSearch] = usePersistentState('table:performance:search:v1', '', isStringValue);
  const [tierFilter, setTierFilter] = usePersistentState<TierFilter>('table:performance:tier:v1', 'all', isTierFilter);
  const [sortKey, setSortKey] = useState<SortKey>('rank');
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const deferredSearch = useDeferredValue(search);

  const filtered = useMemo(() => {
    let result = [...riders];
    if (deferredSearch.trim()) {
      const query = deferredSearch.trim().toLowerCase();
      result = result.filter(
        (r) => r.employeeName.toLowerCase().includes(query) || r.city?.toLowerCase().includes(query),
      );
    }
    if (tierFilter !== 'all') result = result.filter((r) => r.tier === tierFilter);
    result.sort((a, b) => {
      const aVal = a[sortKey];
      const bVal = b[sortKey];
      if (typeof aVal === 'string' && typeof bVal === 'string') {
        return sortDir === 'asc' ? aVal.localeCompare(bVal, 'ar') : bVal.localeCompare(aVal, 'ar');
      }
      const diff = (aVal as number) - (bVal as number);
      return sortDir === 'asc' ? diff : -diff;
    });
    return result;
  }, [riders, deferredSearch, tierFilter, sortKey, sortDir]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortKey(key); setSortDir(key === 'employeeName' ? 'asc' : 'desc'); }
  };
  const hasActiveFilters = Boolean(search.trim() || tierFilter !== 'all');
  const resetFilters = () => {
    setSearch('');
    setTierFilter('all');
  };

  const tiers: { value: TierFilter; label: string }[] = [
    { value: 'all', label: t('dashFilterAll') },
    { value: 'excellent', label: t('dashTierExcellent') },
    { value: 'good', label: t('dashTierGood') },
    { value: 'average', label: t('dashTierAverage') },
    { value: 'weak', label: t('dashTierWeak') },
  ];

  return (
    <div className="bg-card shadow-card overflow-hidden rounded-lg">
      {/* Header */}
      <div className="px-5 py-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-foreground">{t('dashDetailedTableTitle')}</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            {t('dashRidersOfTotal', { shown: filtered.length, total: riders.length })}
          </p>
        </div>
        <div className="flex items-center gap-2 w-full md:w-auto">
          {/* Search */}
          <div className="relative flex-1 md:w-52">
            <Search size={14} className="absolute start-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('dashSearchByName')}
              aria-label={t('dashSearchByName')}
              className="h-9 w-full rounded-xl border-field bg-field-bg ps-8 pe-3 text-sm"
              dir={i18n.dir()}
            />
          </div>
          {/* Tier filter */}
          <div className="flex gap-1 bg-field-bg border border-field rounded-xl p-0.5">
            {tiers.map((tier) => (
              <Button type="button" variant="ghost" size="sm"
                key={tier.value}
                onClick={() => setTierFilter(tier.value)}
                aria-pressed={tierFilter === tier.value}
                className={`h-8 px-2.5 rounded-lg text-sm ${
                  tierFilter === tier.value
                    ? 'bg-card text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {tier.label}
              </Button>
            ))}
          </div>
          {hasActiveFilters && (
            <Button type="button" variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={resetFilters} aria-label={t('dashClearFilters')}>
              <X size={14} />
            </Button>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table data-sort-managed className="data-table w-full text-sm">
          <thead>
            <tr className="border-t border-b border-border/50 bg-muted/20">
              {[
                { key: 'rank' as SortKey, label: '#' },
                { key: 'employeeName' as SortKey, label: t('dashColRider') },
                { key: 'totalOrders' as SortKey, label: t('dashColOrders') },
                { key: 'avgOrdersPerDay' as SortKey, label: t('dashColAvgPerDay') },
                { key: 'performanceScore' as SortKey, label: t('dashColScore') },
                { key: 'growthPct' as SortKey, label: t('dashColGrowth') },
                { key: 'consistencyRatio' as SortKey, label: t('dashColConsistency') },
              ].map((col) => (
                <th
                  key={col.key}
                  scope="col"
                  aria-sort={sortKey === col.key ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
                  className="px-1.5 py-2.5 text-xs font-bold text-muted-foreground text-start
                             cursor-pointer hover:text-foreground select-none whitespace-nowrap"
                >
                  <Button variant="ghost" type="button" onClick={() => handleSort(col.key)} className="h-auto min-h-0 gap-1 rounded bg-transparent p-0 text-xs text-inherit hover:bg-transparent">
                    {col.label}
                    <SortIcon colKey={col.key} sortKey={sortKey} sortDir={sortDir} />
                  </Button>
                </th>
              ))}
              <th className="px-1.5 py-2.5 text-xs font-bold text-muted-foreground text-center">{t('dashColActions')}</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="ta-td text-muted-foreground">
                  <div className="flex flex-col items-center gap-2 py-6">
                    <span>{t('dashNoMatchingResults')}</span>
                    <Button type="button" variant="outline" size="sm" onClick={resetFilters}>
                      {t('dashClearFilters')}
                    </Button>
                  </div>
                </td>
              </tr>
            ) : (
              filtered.map((rider) => (
                <tr
                  key={rider.employeeId}
                  className="border-b border-border/30 hover:bg-muted/20 transition-colors"
                >
                  <td className="ta-td font-bold text-muted-foreground w-10">
                    {rider.rank}
                  </td>
                  <td className="ta-td">
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => onRiderClick?.(rider.employeeId)}
                      className="h-auto min-h-0 flex-col items-start gap-0 rounded p-0 text-start hover:bg-transparent"
                    >
                      <span className="text-sm font-bold text-foreground hover:underline">{rider.employeeName}</span>
                      {rider.city && (
                        <span className="text-xs font-normal text-muted-foreground">{localizedCityLabel(rider.city, i18n.language)}</span>
                      )}
                    </Button>
                  </td>
                  <td className="ta-td font-bold text-foreground">
                    {rider.totalOrders.toLocaleString('en-US')}
                  </td>
                  <td className="ta-td text-foreground">
                    {rider.avgOrdersPerDay.toFixed(1)}
                  </td>
                  <td className="ta-td">
                    <ScoreRing score={rider.performanceScore} />
                  </td>
                  <td className="ta-td">
                    <GrowthBadge pct={rider.growthPct} />
                  </td>
                  <td className="ta-td">
                    <ConsistencyBar ratio={rider.consistencyRatio} />
                  </td>
                  <td className="ta-td text-center" onClick={(e) => e.stopPropagation()}>
                    <OverflowMenu
                      variant="kebab"
                      // Inline-end: the actions column is the last one, so the menu opens back into the table in both directions.
                      align="right"
                      label={t('dashRiderOptions', { name: rider.employeeName })}
                      items={[
                        {
                          id: 'profile',
                          label: t('dashMenuProfile'),
                          icon: <User size={14} />,
                          onClick: () => onRiderClick?.(rider.employeeId),
                        },
                        {
                          id: 'analytics',
                          label: t('dashMenuAnalytics'),
                          icon: <BarChart2 size={14} />,
                          onClick: () => onRiderClick?.(rider.employeeId),
                        },
                        {
                          id: 'report',
                          label: t('dashMenuExport'),
                          icon: <FileText size={14} />,
                        },
                      ]}
                    />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

