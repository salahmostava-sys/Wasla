import { useCallback, useMemo, useState } from 'react';
import { format, subDays } from 'date-fns';
import { TrendingDown, TrendingUp, ArrowLeftRight, BarChart3 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatCurrency } from '@shared/lib/formatters';
import { DateRangeField } from '@shared/components/DateRangeField';
import { TableStatusPanel } from '@shared/components/ui/table-status-panel';
import { useTreasury } from '../hooks/useTreasury';
import type { TreasuryCategory } from '../types/treasury';
import { ProgressFill } from '@shared/components/ui/progress-indicators';

/**
 * One tile spec, so the four KPI cards stop repeating near-identical markup with
 * slightly different palette shades. `tone` maps to the semantic tokens the rest of
 * the app already uses for money in/out, which also gives correct dark-mode contrast
 * without a per-card `dark:` override.
 */
type Tone = 'success' | 'destructive' | 'info';

const TONE_CLASSES: Record<Tone, { text: string; iconBg: string; border: string; ring: string }> = {
  success: { text: 'text-success', iconBg: 'bg-success/10', border: 'border-success/30', ring: 'ring-success/40' },
  destructive: { text: 'text-destructive', iconBg: 'bg-destructive/10', border: 'border-destructive/30', ring: 'ring-destructive/40' },
  info: { text: 'text-info', iconBg: 'bg-info/10', border: 'border-border', ring: 'ring-info/40' },
};

function KpiTile({
  tone, icon, label, value, footer, emphasised = false,
}: Readonly<{
  tone: Tone;
  icon: React.ReactNode;
  label: string;
  value: string;
  footer: React.ReactNode;
  emphasised?: boolean;
}>) {
  const classes = TONE_CLASSES[tone];
  const emphasis = emphasised ? `ring-2 ${classes.ring}` : '';
  return (
    <div className={`bg-card rounded-xl p-4 border ${classes.border} ${emphasis}`}>
      <div className="flex items-center gap-2 mb-2">
        <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${classes.iconBg}`}>{icon}</div>
        <span className="text-xs text-muted-foreground">{label}</span>
      </div>
      <p className={`text-xl font-semibold tabular-nums ${classes.text}`}>{value}</p>
      <p className="text-xs text-muted-foreground mt-0.5">{footer}</p>
    </div>
  );
}

function CategoryBreakdown({
  tone, heading, headingIcon, total, categories, emptyLabel, pctKey, categoryTotal, operationCount,
}: Readonly<{
  tone: Extract<Tone, 'success' | 'destructive'>;
  heading: string;
  headingIcon: React.ReactNode;
  total: number;
  categories: readonly TreasuryCategory[];
  emptyLabel: string;
  pctKey: string;
  categoryTotal: (id: string) => number;
  operationCount: (id: string) => number;
}>) {
  const { t } = useTranslation();
  const classes = TONE_CLASSES[tone];

  return (
    <section className={`bg-card border ${classes.border} rounded-xl overflow-hidden`}>
      <div className={`px-4 py-3 border-b ${classes.border} ${classes.iconBg} flex items-center justify-between gap-2`}>
        <h3 className={`font-bold flex items-center gap-2 text-sm ${classes.text}`}>
          {headingIcon} {heading}
        </h3>
        {/* `formatCurrency` (two decimals) as before — the shared helper, so this badge
            keeps the exact figure it printed previously. */}
        <span className={`text-xs font-bold tabular-nums px-2 py-0.5 rounded-full ${classes.iconBg} ${classes.text}`}>
          {formatCurrency(total)}
        </span>
      </div>
      <div className="divide-y divide-border/30">
        {categories.length === 0 ? (
          <TableStatusPanel status="empty" title={emptyLabel} className="min-h-32 py-6" />
        ) : (
          categories.map((category) => {
            const categorySum = categoryTotal(category.id);
            const pct = total > 0 ? (categorySum / total) * 100 : 0;
            return (
              <div key={category.id} className="px-4 py-3 hover:bg-muted/20 transition-colors">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <div className="min-w-0">
                    <span className="text-sm font-semibold text-foreground">{category.name}</span>
                    <span className="text-xs text-muted-foreground ms-2">
                      {t('treasuryOperationsCount', { count: operationCount(category.id) })}
                    </span>
                  </div>
                  <div className="text-end shrink-0">
                    <span className={`text-sm font-bold tabular-nums ${classes.text}`}>{categorySum.toLocaleString('en-US')}</span>
                    <span className="text-xs text-muted-foreground ms-1">{t('currencySar')}</span>
                  </div>
                </div>
                {categorySum > 0 ? (
                  <>
                    <div
                      className={`h-1.5 w-full rounded-full overflow-hidden ${classes.iconBg}`}
                      role="progressbar"
                      aria-valuenow={Math.round(pct)}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`${category.name} — ${t(pctKey, { pct: pct.toFixed(1) })}`}
                    >
                      <ProgressFill value={pct} className={`rounded-full ${classes.text.replace('text-', 'bg-')}`} />
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">{t(pctKey, { pct: pct.toFixed(1) })}</p>
                  </>
                ) : (
                  <p className="text-xs text-muted-foreground italic">{t('treasuryNoOperationsInPeriod')}</p>
                )}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}

export function TreasuryCategorySummaryTab() {
  const { t } = useTranslation();
  const [from, setFrom] = useState(format(subDays(new Date(), 30), 'yyyy-MM-dd'));
  const [to, setTo] = useState(format(new Date(), 'yyyy-MM-dd'));

  // This tab never shows account balances, so skip the ledger-wide balance query.
  const { categories, transactions, isLoading } = useTreasury(from, to, { balances: false });

  const incomeCategories = useMemo(
    () => categories.filter((category) => category.type === 'income'),
    [categories],
  );
  const expenseCategories = useMemo(
    () => categories.filter((category) => category.type === 'expense'),
    [categories],
  );

  // One pass over the period's transactions instead of one filter per category.
  const { byCategory, transferTotal } = useMemo(() => {
    const grouped = new Map<string, { total: number; count: number }>();
    let transfers = 0;
    for (const transaction of transactions) {
      const amount = Number(transaction.amount);
      if (transaction.type === 'transfer') transfers += amount;
      if (!transaction.category_id) continue;
      const entry = grouped.get(transaction.category_id) ?? { total: 0, count: 0 };
      entry.total += amount;
      entry.count += 1;
      grouped.set(transaction.category_id, entry);
    }
    return { byCategory: grouped, transferTotal: transfers };
  }, [transactions]);

  const categoryTotal = useCallback((categoryId: string) => byCategory.get(categoryId)?.total ?? 0, [byCategory]);
  const operationCount = useCallback((categoryId: string) => byCategory.get(categoryId)?.count ?? 0, [byCategory]);

  const totalIncome = incomeCategories.reduce((sum, category) => sum + categoryTotal(category.id), 0);
  const totalExpense = expenseCategories.reduce((sum, category) => sum + categoryTotal(category.id), 0);
  const net = totalIncome - totalExpense;
  const netPositive = net >= 0;

  return (
    <div className="space-y-6 mt-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm font-semibold text-foreground">{t('treasuryPeriodLabel')}</span>
        <DateRangeField
          from={from}
          to={to}
          onChange={(next) => { setFrom(next.from); setTo(next.to); }}
          className="w-full sm:w-56"
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <KpiTile
          tone="success"
          icon={<TrendingUp size={16} className="text-success" aria-hidden />}
          label={t('treasuryTotalIncome')}
          value={totalIncome.toLocaleString('en-US')}
          footer={t('currencySar')}
        />
        <KpiTile
          tone="destructive"
          icon={<TrendingDown size={16} className="text-destructive" aria-hidden />}
          label={t('treasuryTotalExpenses')}
          value={totalExpense.toLocaleString('en-US')}
          footer={t('currencySar')}
        />
        <KpiTile
          tone="info"
          icon={<ArrowLeftRight size={16} className="text-info" aria-hidden />}
          label={t('treasuryTotalTransfers')}
          value={transferTotal.toLocaleString('en-US')}
          footer={t('currencySar')}
        />
        <KpiTile
          emphasised
          tone={netPositive ? 'success' : 'destructive'}
          icon={<BarChart3 size={16} className={netPositive ? 'text-success' : 'text-destructive'} aria-hidden />}
          label={t('treasuryNet')}
          value={`${netPositive ? '+' : ''}${net.toLocaleString('en-US')}`}
          footer={(
            // Profit and loss were signalled by colour and a sign only; the word is
            // now part of the tile.
            <span className="flex items-center gap-1 font-semibold">
              {netPositive ? <TrendingUp size={11} aria-hidden /> : <TrendingDown size={11} aria-hidden />}
              {netPositive ? t('treasuryProfit') : t('treasuryLoss')}
            </span>
          )}
        />
      </div>

      {isLoading ? (
        <TableStatusPanel status="loading" title={t('loading')} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <CategoryBreakdown
            tone="success"
            heading={t('treasuryIncomeCategories')}
            headingIcon={<TrendingUp size={15} aria-hidden />}
            total={totalIncome}
            categories={incomeCategories}
            emptyLabel={t('treasuryNoIncomeCategories')}
            pctKey="treasuryPctOfIncome"
            categoryTotal={categoryTotal}
            operationCount={operationCount}
          />
          <CategoryBreakdown
            tone="destructive"
            heading={t('treasuryExpenseCategories')}
            headingIcon={<TrendingDown size={15} aria-hidden />}
            total={totalExpense}
            categories={expenseCategories}
            emptyLabel={t('treasuryNoExpenseCategories')}
            pctKey="treasuryPctOfExpenses"
            categoryTotal={categoryTotal}
            operationCount={operationCount}
          />
        </div>
      )}
    </div>
  );
}
