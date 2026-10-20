import { useTranslation } from 'react-i18next';
import { formatCurrency, formatNumber } from '@shared/lib/formatters';
import { TrendingUp, TrendingDown, Lightbulb, BarChart3 } from 'lucide-react';

/* ── Smart Recommendations sub-component ─────────────────────── */
export function PlatformProfitCard({
  p,
}: Readonly<{ p: { name: string; revenue: number; salary: number; orders: number } }>) {
  const { t: tr } = useTranslation();
  const profit = p.revenue - p.salary;
  const isProfitable = profit > 0;
  const marginPct = p.revenue > 0 ? ((profit / p.revenue) * 100).toFixed(0) : '0';
  return (
    <div
      className={`rounded-lg border p-4 ${isProfitable ? 'border-success/30 bg-success/5' : 'border-destructive/30 bg-destructive/5'}`}
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <span className="text-base font-bold text-foreground">{p.name}</span>
        <span
          className={`flex items-center gap-1 rounded-full px-3 py-1 text-sm font-bold ${isProfitable ? 'bg-success/10 text-success' : 'bg-destructive/10 text-destructive'}`}
        >
          {isProfitable ? (
            <TrendingUp size={14} aria-hidden />
          ) : (
            <TrendingDown size={14} aria-hidden />
          )}
          {isProfitable ? tr('pageUiProfitPercent', { percent: marginPct }) : tr('pageUiLoss')}
        </span>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <div className="rounded-lg bg-background/70 px-3 py-2">
          <p className="text-sm font-medium text-muted-foreground">{tr('pageUiRevenue')}</p>
          <p className="mt-1 text-lg font-bold text-success">
            {p.revenue > 0 ? formatCurrency(p.revenue, tr('pageUiSar')) : '—'}
          </p>
        </div>
        <div className="rounded-lg bg-background/70 px-3 py-2">
          <p className="text-sm font-medium text-muted-foreground">{tr('pageUiSalaries')}</p>
          <p className="mt-1 text-lg font-bold text-destructive">
            {p.salary > 0 ? formatCurrency(p.salary, tr('pageUiSar')) : '—'}
          </p>
        </div>
        <div className="rounded-lg bg-background/70 px-3 py-2">
          <p className="text-sm font-medium text-muted-foreground">{tr('pageUiDifference')}</p>
          <p
            className={`mt-1 text-lg font-bold ${isProfitable ? 'text-success' : 'text-destructive'}`}
          >
            {profit > 0 ? '+' : ''}
            {formatCurrency(profit, tr('pageUiSar'))}
          </p>
        </div>
      </div>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">
        {formatNumber(p.orders)} {tr('pageUiOrders')}
        {p.revenue > 0 &&
          p.orders > 0 &&
          tr('pageUiAverageOrderRevenue', {
            amount: formatCurrency(p.revenue / p.orders, tr('pageUiSar')),
          })}
        {p.salary > 0 &&
          p.orders > 0 &&
          tr('pageUiSalaryPerOrder', {
            amount: formatCurrency(p.salary / p.orders, tr('pageUiSar')),
          })}
      </p>
    </div>
  );
}

export function SmartRecommendations({
  revenue,
  expenses,
  balance,
  platformStats,
}: Readonly<{
  revenue: number;
  expenses: number;
  balance: number;
  platformStats: {
    platforms: { name: string; revenue: number; salary: number; orders: number }[];
  } | null;
}>) {
  const { t: tr } = useTranslation();
  const platforms = platformStats?.platforms ?? [];

  function renderFinanceRecommendations() {
    return (
      <div className="space-y-2.5">
        {platforms.length > 0 && renderPlatformRecommendations()}
        {balance < 0 && renderMonthlyLossAdvice()}
        {balance >= 0 && balance >= expenses * 0.3 && renderExcellentMarginAdvice()}
      </div>
    );
  }

  function renderPlatformRecommendations() {
    return (
      <div className="bg-primary/5 rounded-lg px-4 py-3">
        {renderRecommendationsTitle()}
        <div className="space-y-3">
          {platforms.map((p) => (
            <PlatformProfitCard key={p.name} p={p} />
          ))}
        </div>
        {platforms.some((p) => p.revenue > 0) && renderPlatformAdvice()}
      </div>
    );
  }

  function renderExcellentMarginAdvice() {
    const profitMargin = revenue > 0 ? ((balance / revenue) * 100).toFixed(0) : '0';
    return (
      <div className="flex items-start gap-2 bg-success/10 rounded-lg px-3 py-2.5">
        <TrendingUp size={18} className="text-success flex-shrink-0 mt-0.5" aria-hidden />
        <div>
          <p className="text-sm font-semibold text-success">
            {tr('pageUiExcellentMargin', { percent: profitMargin })}
          </p>
          <p className="text-xs text-muted-foreground mt-0.5">{tr('pageUiKeepPerformance')}</p>
        </div>
      </div>
    );
  }

  function renderMonthlyLossAdvice() {
    return (
      <div className="flex items-start gap-2 bg-destructive/10 rounded-lg px-3 py-2.5">
        <TrendingDown size={18} className="text-destructive flex-shrink-0 mt-0.5" aria-hidden />
        <div>
          <p className="text-sm font-semibold text-destructive">
            {tr('pageUiMonthlyLoss', {
              amount: formatCurrency(Math.abs(balance), tr('pageUiSar')),
            })}
          </p>
          <p className="text-xs text-muted-foreground mt-0.5">
            {platforms.length > 0
              ? tr('pageUiIncreasePlatformOrders', {
                  platform: platforms[0].name,
                })
              : tr('pageUiIncreaseRevenue')}
          </p>
        </div>
      </div>
    );
  }

  function renderRecommendationsTitle() {
    return (
      <p className="mb-3 text-base font-bold text-foreground flex items-center gap-2">
        <BarChart3 size={16} className="text-primary" />
        <span>{tr('pageUiPlatformAnalysis')}</span>
      </p>
    );
  }

  function renderPlatformAdvice() {
    const profitable = platforms.filter((platform) => platform.revenue > platform.salary);
    const losing = platforms.filter(
      (platform) => platform.revenue > 0 && platform.revenue <= platform.salary,
    );
    return (
      <p className="flex items-start gap-1.5 text-xs text-muted-foreground mt-3 bg-muted/30 rounded-lg px-3 py-2">
        <Lightbulb size={13} className="mt-0.5 flex-shrink-0 text-warning" aria-hidden />
        <span>
          <strong>{tr('pageUiAdvice')}</strong>{' '}
          {losing.length > 0
            ? tr('pageUiPlatformAdvice', {
                platform: profitable[0]?.name ?? tr('pageUiProfitablePlatforms'),
                losing: losing.map((l) => l.name).join(tr('pageUiAndSeparator')),
              })
            : tr('pageUiAllProfitable')}
        </span>
      </p>
    );
  }

  return (
    <div className="rounded-lg border border-primary/20 bg-card p-5 shadow-card">
      <h3 className="mb-3 flex items-center gap-2 text-base font-bold text-foreground">
        <Lightbulb size={18} className="text-warning" />
        <span>{tr('pageUiSmartRecommendations')}</span>
      </h3>
      {renderFinanceRecommendations()}
    </div>
  );
}
