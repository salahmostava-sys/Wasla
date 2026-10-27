import { useTranslation } from 'react-i18next';
import { formatCurrency } from '@shared/lib/formatters';
import { RefreshCw, Calendar, TrendingUp, TrendingDown, Wallet, Copy } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
} from '@shared/components/ui/alert-dialog';
import { useFinance } from '@modules/finance/hooks/useFinance';
import { type FinanceTransaction } from '@services/financeService';
import { TabsContent, TabsList, TabsTrigger } from '@shared/components/ui/tabs';
import { TreasuryTab } from './TreasuryTab';
import { TreasurySettingsTab } from './TreasurySettingsTab';
import { TreasuryCategorySummaryTab } from './TreasuryCategorySummaryTab';
import { SmartRecommendations } from '@modules/finance/components/FinanceInsights';
import { TransactionTableProps, TransactionTable } from '@modules/finance/components/FinanceTransactionTable';

export function FinanceMonthlySummary({
  revenue,
  expenses,
  balance,
  revenueCount,
  expenseCount,
}: Readonly<{
  revenue: number;
  expenses: number;
  balance: number;
  revenueCount: number;
  expenseCount: number;
}>) {
  const { t: tr } = useTranslation();
  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      <div
        data-summary-tone="success"
        className="summary-tone-card flex items-center gap-4 rounded-lg bg-card p-5 shadow-card"
      >
        <div className="w-12 h-12 rounded-xl bg-success/10 flex items-center justify-center">
          <TrendingUp size={22} className="text-success" />
        </div>
        <div>
          <p className="text-xs text-muted-foreground">{tr('pageUiRevenue')}</p>
          <p className="text-2xl font-semibold text-foreground">
            {formatCurrency(revenue, tr('pageUiSar'))}
          </p>
          <p className="text-xs text-muted-foreground">
            {revenueCount} {tr('pageUiTransactions')}
          </p>
        </div>
      </div>
      <div
        data-summary-tone="destructive"
        className="summary-tone-card flex items-center gap-4 rounded-lg bg-card p-5 shadow-card"
      >
        <div className="w-12 h-12 rounded-xl bg-destructive/10 flex items-center justify-center">
          <TrendingDown size={22} className="text-destructive" />
        </div>
        <div>
          <p className="text-xs text-muted-foreground">{tr('pageUiExpenses')}</p>
          <p className="text-2xl font-semibold text-foreground">
            {formatCurrency(expenses, tr('pageUiSar'))}
          </p>
          <p className="text-xs text-muted-foreground">
            {expenseCount} {tr('pageUiTransactions')}
          </p>
        </div>
      </div>
      <FinanceBalanceCard balance={balance} />
    </div>
  );
}

export function financeBalanceAppearance(balance: number) {
  // Nothing recorded (or income exactly equal to spending) is neither a profit
  // nor a loss; calling an empty month «ربح» was misleading.
  if (balance === 0)
    return {
      tone: 'info',
      ring: 'ring-border',
      background: 'bg-muted',
      icon: 'text-muted-foreground',
      prefix: '',
      statusKey: 'pageUiBreakEven',
      resultKey: 'pageUiBreakEvenResult',
    };
  if (balance > 0)
    return {
      tone: 'success',
      ring: 'ring-success/40',
      background: 'bg-success/10',
      icon: 'text-success',
      prefix: '+',
      statusKey: 'pageUiProfitable',
      resultKey: 'pageUiProfit',
    };
  return {
    tone: 'destructive',
    ring: 'ring-destructive/40',
    background: 'bg-destructive/10',
    icon: 'text-destructive',
    prefix: '',
    statusKey: 'pageUiLosing',
    resultKey: 'pageUiLoss',
  };
}

export function FinanceBalanceCard({ balance }: Readonly<{ balance: number }>) {
  const { t: tr } = useTranslation();
  const appearance = financeBalanceAppearance(balance);
  return (
    <div
      data-summary-tone={appearance.tone}
      className={`summary-tone-card flex items-center gap-4 rounded-lg bg-card p-5 shadow-card ring-2 ${appearance.ring}`}
    >
      <div
        className={`w-12 h-12 rounded-xl flex items-center justify-center ${appearance.background}`}
      >
        <Wallet size={22} className={appearance.icon} />
      </div>
      <div>
        <p className="text-xs text-muted-foreground">{tr('pageUiCurrentBalance')}</p>
        <p className="text-2xl font-semibold text-foreground">
          {appearance.prefix}
          {formatCurrency(balance, tr('pageUiSar'))}
        </p>
        <p className="text-xs font-semibold">{tr(appearance.statusKey)}</p>
      </div>
    </div>
  );
}

export function FinanceDeleteConfirmation({
  deleteTarget,
  isDeleting,
  setDeleteTarget,
  confirmDelete,
}: Readonly<{
  deleteTarget: FinanceTransaction | null;
  isDeleting: boolean;
  setDeleteTarget: (value: FinanceTransaction | null) => void;
  confirmDelete: () => Promise<void>;
}>) {
  const { t: tr, i18n } = useTranslation();
  function renderFinanceDeleteHeader() {
    return (
      <AlertDialogHeader>
        <AlertDialogTitle>{tr('pageUiDeleteTransaction')}</AlertDialogTitle>
        <AlertDialogDescription>
          <FinanceDeleteDescription deleteTarget={deleteTarget} />
        </AlertDialogDescription>
      </AlertDialogHeader>
    );
  }

  return (
    <AlertDialog
      open={deleteTarget !== null}
      onOpenChange={(open) => {
        if (!open && !isDeleting) setDeleteTarget(null);
      }}
    >
      <AlertDialogContent dir={i18n.dir()}>
        {renderFinanceDeleteHeader()}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isDeleting}>{tr('pageUiCancel')}</AlertDialogCancel>
          <Button
            variant="destructive"
            disabled={isDeleting}
            onClick={() => {
              confirmDelete();
            }}
          >
            {isDeleting ? tr('pageUiDeleting') : tr('pageUiConfirmDelete')}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function FinanceDeleteDescription({
  deleteTarget,
}: Readonly<{ deleteTarget: FinanceTransaction | null }>) {
  const { t: tr } = useTranslation();
  return tr('pageUiDeleteTransactionDescription', {
    description: financeDeleteDescription(deleteTarget),
    amount: formatCurrency(deleteTarget?.amount ?? 0, tr('pageUiSar')),
  });
}

export function FinancePageActions({
  monthLabel,
  syncSalaries,
  isSyncing,
  handleCarryOver,
  carryingOver,
  expenseCount,
}: Readonly<
  Pick<ReturnType<typeof useFinance>, 'syncSalaries' | 'isSyncing'> & {
    monthLabel: string;
    handleCarryOver: () => Promise<void>;
    carryingOver: boolean;
    expenseCount: number;
  }
>) {
  const { t: tr } = useTranslation();
  return (
    <>
      <div className="inline-flex items-center rounded-xl bg-muted/40 px-3 py-1.5 border border-border/50 text-xs font-bold text-muted-foreground">
        <Calendar size={13} className="me-1.5 text-primary/70" />
        {monthLabel}
      </div>
      <Button
        variant="outline"
        size="sm"
        onClick={() => {
          syncSalaries();
        }}
        disabled={isSyncing}
        className="gap-1.5 h-8 text-xs"
      >
        <RefreshCw size={13} className={isSyncing ? 'animate-spin' : ''} />{' '}
        {tr('pageUiSyncSalaries')}
      </Button>
      <Button
        variant="outline"
        size="sm"
        onClick={handleCarryOver}
        disabled={carryingOver || expenseCount === 0}
        className="gap-1.5 h-8 text-xs"
      >
        <Copy size={13} /> {tr('pageUiCarryExpenses')}
      </Button>
    </>
  );
}

export function FinanceSectionTabs({ canViewTreasury }: Readonly<{ canViewTreasury: boolean }>) {
  const { t: tr } = useTranslation();
  return (
    <div className="w-full overflow-x-auto pb-2 scrollbar-hide">
      <TabsList className="bg-muted inline-flex min-w-max h-auto p-1">
        <TabsTrigger value="monthly">{tr('pageUiMonthlyAnalysis')}</TabsTrigger>
        {canViewTreasury && <TabsTrigger value="treasury">{tr('pageUiTreasury')}</TabsTrigger>}
        <TabsTrigger value="category-summary">{tr('pageUiCategorySummary')}</TabsTrigger>
        {canViewTreasury && (
          <TabsTrigger value="settings">{tr('pageUiAccountSettings')}</TabsTrigger>
        )}
      </TabsList>
    </div>
  );
}

export function FinanceTreasuryPanels({ canViewTreasury }: Readonly<{ canViewTreasury: boolean }>) {
  return (
    <>
      {canViewTreasury && (
        <TabsContent value="treasury">
          <TreasuryTab />
        </TabsContent>
      )}
      <TabsContent value="category-summary">
        <TreasuryCategorySummaryTab />
      </TabsContent>
      {canViewTreasury && (
        <TabsContent value="settings">
          <TreasurySettingsTab />
        </TabsContent>
      )}
    </>
  );
}

export function FinanceRecommendations({
  loading,
  revenue,
  expenses,
  balance,
  platformStats,
}: Readonly<
  Pick<
    ReturnType<typeof useFinance>,
    'loading' | 'revenue' | 'expenses' | 'balance' | 'platformStats'
  >
>) {
  return (
    !loading &&
    (revenue > 0 || expenses > 0) && (
      <SmartRecommendations
        revenue={revenue}
        expenses={expenses}
        balance={balance}
        platformStats={platformStats}
      />
    )
  );
}

export function FinanceTransactionSection({
  total,
  ...tableProps
}: Readonly<TransactionTableProps & { total: number }>) {
  const { t: tr } = useTranslation();
  const isRevenue = tableProps.type === 'revenue';
  const appearance = isRevenue
    ? {
        border: 'border-success/30',
        header: 'bg-success/5',
        heading: 'text-success',
        amount: 'text-success',
        title: 'pageUiRevenue',
        icon: Wallet,
      }
    : {
        border: 'border-destructive/30',
        header: 'bg-destructive/5',
        heading: 'text-destructive',
        amount: 'text-destructive',
        title: 'pageUiExpenses',
        icon: TrendingDown,
      };
  const Icon = appearance.icon;
  return (
    <div className={`overflow-hidden rounded-lg border bg-card shadow-card ${appearance.border}`}>
      <div
        className={`px-4 py-3 border-b border-border/50 flex items-center justify-between ${appearance.header}`}
      >
        <h3 className={`flex items-center gap-1.5 text-sm font-bold ${appearance.heading}`}>
          <Icon size={14} aria-hidden /> {tr(appearance.title)}
        </h3>
        <span className={`text-xs font-bold ${appearance.amount}`}>
          {formatCurrency(total, tr('pageUiSar'))}
        </span>
      </div>
      <TransactionTable {...tableProps} />
    </div>
  );
}

export function financeDeleteDescription(transaction: FinanceTransaction | null): string | undefined {
  return transaction?.description || transaction?.category;
}
