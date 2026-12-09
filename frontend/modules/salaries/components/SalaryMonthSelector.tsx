import { useMemo, type CSSProperties } from 'react';
import { Wallet, Package, Clock } from 'lucide-react';
import { SummaryMetricCard } from '@shared/components/SummaryMetricCard';
import { Skeleton } from '@shared/components/ui/skeleton';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { SalaryEngineStatusBadge } from '@modules/salaries/components/SalaryEngineStatusBadge';
import { isAdministrativeJobTitle } from '@modules/salaries/lib/salaryUtils';
import type { SalaryRow } from '@modules/salaries/types/salary.types';

interface SalaryMonthSelectorProps {
  loadingData: boolean;
  previewBackendError: string | null;
  isRefreshingPreview?: boolean;
}

export function SalaryMonthSelector(props: Readonly<SalaryMonthSelectorProps>) {
  const { loadingData, previewBackendError, isRefreshingPreview = false } = props;
  const { t } = useTranslation();

  return (
    <div className="flex items-center justify-between gap-3 flex-wrap">
      <div>
        <nav className="page-breadcrumb">
          <span>{t('home')}</span>
          <span className="page-breadcrumb-sep">/</span>
          <span>{t('monthlyPayroll')}</span>
        </nav>
        <h1 className="page-title flex items-center gap-2"><Wallet size={20} /> {t('monthlyPayroll')}</h1>
        <div className="mt-1">
          <SalaryEngineStatusBadge
            loadingData={loadingData}
            previewBackendError={previewBackendError}
            isRefreshingPreview={isRefreshingPreview}
          />
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Link
          to="/orders"
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-field bg-field-bg px-3 text-xs font-bold text-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
        >
          <Package size={13} />
          {t('orders')}
        </Link>
        <Link
          to="/orders?tab=shifts"
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-field bg-field-bg px-3 text-xs font-bold text-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
        >
          <Clock size={13} />
          {t('shifts')}
        </Link>
      </div>
    </div>
  );
}

interface SalarySummaryCardsProps {
  totalNet: number;
  platforms: string[];
  platformColors: Record<string, { header: string; headerText: string; cellBg: string; valueColor: string; focusBorder: string }>;
  filtered: SalaryRow[];
  computeRow: (r: SalaryRow) => { totalPlatformSalary: number; totalAdditions: number; totalWithSalary: number; totalDeductions: number; netSalary: number; remaining: number };
  /** While the month's rows load, the tiles show a placeholder instead of a «0» that reads as a real total. */
  loading?: boolean;
}

export function SalarySummaryCards(props: Readonly<SalarySummaryCardsProps>) {
  const { t } = useTranslation();
  const { totalNet, platforms, platformColors, filtered, computeRow, loading = false } = props;

  // FIX Q2: memoize all derived sums so they don't recompute on every parent render.
  // Previously all reduce() calls ran on every render regardless of whether filtered changed.
  const platformTotals = useMemo(
    () => Object.fromEntries(
      platforms.map((p) => [p, filtered.reduce((s, r) => s + (r.platformSalaries[p] || 0), 0)])
    ),
    [filtered, platforms],
  );

  const adminTotal = useMemo(
    () => filtered
      .filter((r) => isAdministrativeJobTitle(r.jobTitle))
      .reduce((s, r) => s + computeRow(r).netSalary, 0),
    [filtered, computeRow],
  );

  const riyal = t('pageUiSaudiRiyal');

  // Totals are tinted summary tiles; a platform has no semantic tone, so its card stays
  // white (DESIGN.md §4) and carries the platform colour as a dot beside its name.
  return (
    <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(auto-fit, minmax(180px, 1fr))` }}>
      <SummaryMetricCard label={t('pageUiTotalSalaries')} value={totalNet.toLocaleString('en-US')} description={riyal} tone="primary" loading={loading} />

      {platforms.map(p => {
        const pc = platformColors[p];
        return (
          <div key={p} data-summary-tone="brand" style={{ '--card-accent-color': pc?.header || 'hsl(var(--primary))' } as CSSProperties} className="summary-tone-card ds-section flex min-w-0 flex-col gap-1.5 px-5 py-[18px]">
            <p className="flex min-w-0 items-center gap-2 text-[13px] font-medium leading-5 text-muted-foreground">
              <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: pc?.header || 'hsl(var(--primary))' }} />
              <span className="truncate">{p}</span>
            </p>
            {loading
              ? <Skeleton className="h-[22px] w-16" aria-label="…" />
              : <p className="kpi-value text-[22px] leading-none text-foreground">{(platformTotals[p] ?? 0).toLocaleString('en-US')}</p>}
            <p className="text-xs text-muted-foreground">{riyal}</p>
          </div>
        );
      })}

      <SummaryMetricCard label={t('pageUiAdministrativeSalaries')} value={adminTotal.toLocaleString('en-US')} description={riyal} tone="info" loading={loading} />
    </div>
  );
}
