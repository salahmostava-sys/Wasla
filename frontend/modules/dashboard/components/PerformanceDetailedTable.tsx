/**
 * PerformanceDetailedTable — Sortable, filterable table showing all riders
 * with scores, growth indicators, and consistency bars.
 */

import { useState, useMemo } from 'react';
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
    if (pct >= 70) return 'bg-emerald-500';
    if (pct >= 50) return 'bg-amber-500';
    return 'bg-rose-500';
  })();
  return (
    <div className="flex items-center gap-2">
      <div className="w-16 h-1.5 bg-muted rounded-full overflow-hidden">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-[11px] font-medium text-muted-foreground">{pct}%</span>
    </div>
  );
}

function GrowthBadge({ pct, direction }: Readonly<{ pct?: number | null; direction?: TrendDirection }>) {
  const safePct = typeof pct === 'number' && Number.isFinite(pct) ? pct : 0;
  const isUp = direction === '↑' || safePct > 0;
  const isDown = direction === '↓' || safePct < 0;
  const color = (() => {
    if (isUp) return 'text-emerald-600';
    if (isDown) return 'text-rose-500';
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
  const [search, setSearch] = usePersistentState('table:performance:search:v1', '', isStringValue);
  const [tierFilter, setTierFilter] = usePersistentState<TierFilter>('table:performance:tier:v1', 'all', isTierFilter);
  const [sortKey, setSortKey] = useState<SortKey>('rank');
  const [sortDir, setSortDir] = useState<SortDir>('asc');

  const filtered = useMemo(() => {
    let result = [...riders];
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      result = result.filter(
        (r) => r.employeeName.toLowerCase().includes(q) || r.city?.toLowerCase().includes(q),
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
  }, [riders, search, tierFilter, sortKey, sortDir]);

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
    { value: 'all', label: 'الكل' },
    { value: 'excellent', label: 'ممتاز' },
    { value: 'good', label: 'جيد' },
    { value: 'average', label: 'متوسط' },
    { value: 'weak', label: 'ضعيف' },
  ];

  return (
    <div className="bg-card shadow-card overflow-hidden rounded-2xl">
      {/* Header */}
      <div className="px-5 py-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-foreground">جدول الأداء التفصيلي</h3>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            {filtered.length} مندوب من أصل {riders.length}
          </p>
        </div>
        <div className="flex items-center gap-2 w-full md:w-auto">
          {/* Search */}
          <div className="relative flex-1 md:w-52">
            <Search size={14} className="absolute start-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث بالاسم..."
              className="h-9 w-full rounded-xl border-[var(--ds-field-border)] bg-[var(--ds-field-bg)] ps-8 pe-3 text-xs"
              dir="rtl"
            />
          </div>
          {/* Tier filter */}
          <div className="flex gap-1 bg-[var(--ds-field-bg)] border border-[var(--ds-field-border)] rounded-xl p-0.5">
            {tiers.map((t) => (
              <Button type="button" variant="ghost" size="sm"
                key={t.value}
                onClick={() => setTierFilter(t.value)}
                className={`h-8 px-2.5 rounded-lg text-[11px] ${
                  tierFilter === t.value
                    ? 'bg-card text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {t.label}
              </Button>
            ))}
          </div>
          {hasActiveFilters && (
            <Button type="button" variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={resetFilters} aria-label="مسح الفلاتر">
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
                { key: 'employeeName' as SortKey, label: 'المندوب' },
                { key: 'totalOrders' as SortKey, label: 'الطلبات' },
                { key: 'avgOrdersPerDay' as SortKey, label: 'المتوسط/يوم' },
                { key: 'performanceScore' as SortKey, label: 'التقييم' },
                { key: 'growthPct' as SortKey, label: 'النمو' },
                { key: 'consistencyRatio' as SortKey, label: 'الانتظام' },
              ].map((col) => (
                <th
                  key={col.key}
                  scope="col"
                  aria-sort={sortKey === col.key ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
                  className="px-3 py-2.5 text-[11px] font-bold text-muted-foreground text-start
                             cursor-pointer hover:text-foreground select-none whitespace-nowrap"
                >
                  <Button variant="ghost" type="button" onClick={() => handleSort(col.key)} className="h-auto min-h-0 gap-1 rounded bg-transparent p-0 text-[11px] text-inherit hover:bg-transparent">
                    {col.label}
                    <SortIcon colKey={col.key} sortKey={sortKey} sortDir={sortDir} />
                  </Button>
                </th>
              ))}
              <th className="px-3 py-2.5 text-[11px] font-bold text-muted-foreground text-center">إجراءات</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="ta-td text-muted-foreground">
                  <div className="flex flex-col items-center gap-2 py-6">
                    <span>لا توجد نتائج مطابقة</span>
                    <Button type="button" variant="outline" size="sm" onClick={resetFilters}>
                      مسح الفلاتر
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
                  <td className="ta-td" onClick={() => onRiderClick?.(rider.employeeId)}>
                    <div>
                      <p className="text-xs font-bold text-foreground hover:underline cursor-pointer">{rider.employeeName}</p>
                      {rider.city && (
                        <p className="text-[10px] text-muted-foreground">{rider.city}</p>
                      )}
                    </div>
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
                      align="left"
                      label={`خيارات ${rider.employeeName}`}
                      items={[
                        {
                          id: 'profile',
                          label: 'الملف الشخصي',
                          icon: <User size={14} />,
                          onClick: () => onRiderClick?.(rider.employeeId),
                        },
                        {
                          id: 'analytics',
                          label: 'تقرير التحليلات',
                          icon: <BarChart2 size={14} />,
                          onClick: () => onRiderClick?.(rider.employeeId),
                        },
                        {
                          id: 'report',
                          label: 'تصدير بيانات المندوب',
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

