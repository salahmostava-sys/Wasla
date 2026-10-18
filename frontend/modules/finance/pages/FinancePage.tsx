import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { financeQueryKeys } from '@modules/finance/lib/queryKeys';
import { formatCurrency, formatNumber } from '@shared/lib/formatters';

import type React from 'react';
import { useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { format } from 'date-fns';
import { ar, enUS } from 'date-fns/locale';
import {
  Plus,
  Trash2,
  RefreshCw,
  Calendar,
  Lock,
  TrendingUp,
  TrendingDown,
  Wallet,
  Copy,
  Lightbulb,
  BarChart3,
} from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { focusInlineEditor } from '@shared/lib/focusInlineEditor';
import { Input } from '@shared/components/ui/input';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
} from '@shared/components/ui/alert-dialog';
import { useTemporalContext } from '@app/providers/TemporalContext';
import { QueryErrorRetry } from '@shared/components/QueryErrorRetry';
import { useFinance } from '@modules/finance/hooks/useFinance';
import { financeService, type FinanceTransaction, type TransactionType } from '@services/financeService';
import { useToast } from '@shared/hooks/use-toast';
import { toast as sonnerToast } from '@shared/components/ui/sonner';
import { usePermissions } from '@shared/hooks/usePermissions';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@shared/components/ui/tabs';
import { TreasuryTab } from '../components/TreasuryTab';
import { TreasurySettingsTab } from '../components/TreasurySettingsTab';
import { TreasuryCategorySummaryTab } from '../components/TreasuryCategorySummaryTab';
import { PageHeader } from '@shared/components/layout/PageScaffold';

/* ── Smart Recommendations sub-component ─────────────────────── */
function PlatformProfitCard({
  p,
}: Readonly<{ p: { name: string; revenue: number; salary: number; orders: number } }>) {
  const { t: tr } = useTranslation();
  const profit = p.revenue - p.salary;
  const isProfitable = profit > 0;
  const marginPct = p.revenue > 0 ? ((profit / p.revenue) * 100).toFixed(0) : '0';
  return (
    <div
      className={`rounded-lg border p-4 ${isProfitable ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/10' : 'border-rose-200 dark:border-rose-800 bg-rose-50/50 dark:bg-rose-950/10'}`}
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <span className="text-base font-bold text-foreground">{p.name}</span>
        <span
          className={`flex items-center gap-1 rounded-full px-3 py-1 text-sm font-bold ${isProfitable ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900 dark:text-emerald-300' : 'bg-rose-100 text-rose-700 dark:bg-rose-900 dark:text-rose-300'}`}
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
          <p className="mt-1 text-lg font-bold text-emerald-600">
            {p.revenue > 0 ? formatCurrency(p.revenue, tr('pageUiSar')) : '—'}
          </p>
        </div>
        <div className="rounded-lg bg-background/70 px-3 py-2">
          <p className="text-sm font-medium text-muted-foreground">{tr('pageUiSalaries')}</p>
          <p className="mt-1 text-lg font-bold text-rose-500">
            {p.salary > 0 ? formatCurrency(p.salary, tr('pageUiSar')) : '—'}
          </p>
        </div>
        <div className="rounded-lg bg-background/70 px-3 py-2">
          <p className="text-sm font-medium text-muted-foreground">{tr('pageUiDifference')}</p>
          <p
            className={`mt-1 text-lg font-bold ${isProfitable ? 'text-emerald-600' : 'text-rose-500'}`}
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

function SmartRecommendations({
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
      <div className="flex items-start gap-2 bg-emerald-50 dark:bg-emerald-950/20 rounded-lg px-3 py-2.5">
        <TrendingUp size={18} className="text-emerald-500 flex-shrink-0 mt-0.5" aria-hidden />
        <div>
          <p className="text-sm font-semibold text-emerald-600">
            {tr('pageUiExcellentMargin', { percent: profitMargin })}
          </p>
          <p className="text-xs text-muted-foreground mt-0.5">{tr('pageUiKeepPerformance')}</p>
        </div>
      </div>
    );
  }

  function renderMonthlyLossAdvice() {
    return (
      <div className="flex items-start gap-2 bg-rose-50 dark:bg-rose-950/20 rounded-lg px-3 py-2.5">
        <TrendingDown size={18} className="text-rose-500 flex-shrink-0 mt-0.5" aria-hidden />
        <div>
          <p className="text-sm font-semibold text-rose-600">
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
        <Lightbulb size={13} className="mt-0.5 flex-shrink-0 text-amber-500" aria-hidden />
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
        <Lightbulb size={18} className="text-amber-500" />
        <span>{tr('pageUiSmartRecommendations')}</span>
      </h3>
      {renderFinanceRecommendations()}
    </div>
  );
}

// ── Shared Table Components ────────────────────────────────────────

type FinanceNewRowForm = { amount: string; description: string };

type TableProps = {
  loading: boolean;
  items: FinanceTransaction[];
  editingId: string | null;
  editField: 'description' | 'amount';
  editText: string;
  setEditText: (v: string) => void;
  setEditingId: (id: string | null) => void;
  startEdit: (id: string, field: 'description' | 'amount', value: string) => void;
  saveEdit: (id: string) => void;
  onRequestDelete: (transaction: FinanceTransaction) => void;
  isDeleting: boolean;
  isSaving: boolean;
  newItem: FinanceNewRowForm;
  setNewItem: Dispatch<SetStateAction<FinanceNewRowForm>>;
  onAddRow: () => void;
};

type TransactionTableProps = TableProps & { type: 'revenue' | 'expense' };

function TransactionTable(props: Readonly<TransactionTableProps>) {
  const { t: tr, i18n } = useTranslation();
  const { type, loading, items, isSaving, newItem, setNewItem, onAddRow } = props;

  const isRev = type === 'revenue';
  const { colorBg, rowBorder, emptyLabel, descriptionLabel } = transactionTableAppearance(type);
  const emptyText = tr(emptyLabel);
  const descPlaceholder = tr(descriptionLabel);

  function renderLoadingTransactions() {
    return (
      <tr>
        <td colSpan={3} className="ta-td text-muted-foreground">
          {tr('pageUiLoading')}
        </td>
      </tr>
    );
  }

  function renderFinanceTableHeader() {
    return (
      <thead>
        <tr className="bg-muted/30">
          <th className="ta-th text-[11px] w-36">{tr('pageUiAmountSar')}</th>
          <th className="ta-th text-start text-[11px]">{tr('pageUiDescription')}</th>
          <th className="ta-th w-10"></th>
        </tr>
      </thead>
    );
  }

  function renderNewTransactionRow() {
    return (
      <tr className={`border-t-2 ${rowBorder}`}>
        <td className="ta-td">
          <Input
            type="number"
            min="0"
            step="0.01"
            placeholder="0"
            value={newItem.amount}
            onChange={(e) => setNewItem((r) => ({ ...r, amount: e.target.value }))}
            className="h-9 text-sm text-center font-bold w-full"
          />
        </td>
        <td className="ta-td">
          <Input
            placeholder={descPlaceholder}
            value={newItem.description}
            onChange={(e) => setNewItem((r) => ({ ...r, description: e.target.value }))}
            className="h-9 text-sm w-full"
            dir={i18n.dir()}
          />
        </td>
        <td className="ta-td">
          <Button
            size="sm"
            aria-label={isRev ? tr('pageUiAddRevenue') : tr('pageUiAddExpense')}
            onClick={onAddRow}
            disabled={isSaving || !newItem.amount}
            className={`h-9 w-9 p-0 text-white ${colorBg}`}
          >
            <Plus size={16} />
          </Button>
        </td>
      </tr>
    );
  }

  function renderStoredTransactions() {
    if (loading) return renderLoadingTransactions();
    if (items.length === 0)
      return (
        <tr>
          <td colSpan={3} className="ta-td text-muted-foreground">
            {emptyText}
          </td>
        </tr>
      );
    return [...items]
      .sort((left, right) => right.date.localeCompare(left.date))
      .map((transaction) => (
        <FinanceTransactionRow key={transaction.id} transaction={transaction} {...props} />
      ));
  }

  return (
    <div className="w-full overflow-x-auto">
      <table className="data-table w-full min-w-[300px] text-sm">
        {renderFinanceTableHeader()}
        <tbody>
          {renderStoredTransactions()}
          {renderNewTransactionRow()}
        </tbody>
      </table>
    </div>
  );
}

export default function FinancePage() {
  const { t: tr, i18n } = useTranslation();
  const { selectedMonth } = useTemporalContext();
  const queryClient = useQueryClient();
  const {
    uid,
    loading,
    error,
    refetch,
    revenue,
    expenses,
    balance,
    revenueItems,
    expenseItems,
    createTransaction,
    deleteTransaction,
    syncSalaries,
    updateTransaction,
    isSaving,
    isDeleting,
    isSyncing,
    platformStats,
  } = useFinance();
  const { toast } = useToast();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editField, setEditField] = useState<'description' | 'amount'>('description');
  const [editText, setEditText] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<FinanceTransaction | null>(null);

  const confirmDelete = async () => {
    if (!deleteTarget || isDeleting) return;
    try {
      await deleteTransaction(deleteTarget.id);
      setDeleteTarget(null);
    } catch {
      // useFinance displays the error; retain the target so the user can retry.
    }
  };

  const startEdit = (id: string, field: 'description' | 'amount', value: string) => {
    setEditingId(id);
    setEditField(field);
    setEditText(value);
  };

  const saveEdit = async (id: string) => {
    if (editField === 'amount') {
      const num = Number(editText);
      if (!Number.isFinite(num) || num <= 0) {
        toast({ title: tr('pageUiPositiveAmountRequired'), variant: 'destructive' });
        return;
      }
      try {
        await updateTransaction({ id, amount: num });
      } catch {
        return; // useFinance reports the save error; retain the editor for a retry.
      }
    } else {
      try {
        await updateTransaction({ id, description: editText });
      } catch {
        return;
      }
    }
    setEditingId(null);
  };

  const monthLabel = format(new Date(`${selectedMonth}-01`), 'MMMM yyyy', {
    locale: i18n.resolvedLanguage === 'en' ? enUS : ar,
  });
  const [newRevenue, setNewRevenue] = useState({ amount: '', description: '' });
  const [newExpense, setNewExpense] = useState({ amount: '', description: '' });
  const [carryingOver, setCarryingOver] = useState(false);
  const carryOverInFlight = useRef(false);

  const handleAddRow = async (type: TransactionType) => {
    const row = type === 'revenue' ? newRevenue : newExpense;
    if (!row.amount || Number(row.amount) <= 0) return;
    const today = new Date().toISOString().split('T')[0];
    await createTransaction({
      type,
      category: type === 'revenue' ? 'إيرادات' : 'مصاريف',
      description: row.description || undefined,
      amount: Number(row.amount),
      month_year: selectedMonth,
      date: today.startsWith(selectedMonth) ? today : `${selectedMonth}-01`,
    });
    if (type === 'revenue') setNewRevenue({ amount: '', description: '' });
    else setNewExpense({ amount: '', description: '' });
  };

  const handleCarryOver = async () => {
    if (expenseItems.length === 0 || carryOverInFlight.current) return;
    carryOverInFlight.current = true;
    setCarryingOver(true);
    try {
      const [y, m] = selectedMonth.split('-').map(Number);
      const nextMonth = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
      const existing = await financeService.getByMonth(nextMonth);
      const copiedIds = new Set(existing.map((row) => row.notes).filter(Boolean));
      // A fast no-op path only; the database owns the final decision and atomic insert.
      const needsCopy = expenseItems.some((item) => !item.is_auto &&
        !copiedIds.has(`carry-over:${selectedMonth}:${item.id}`) &&
        !existing.some((row) => row.type === 'expense' && row.category === item.category &&
          row.amount === item.amount && row.notes == null && row.reference_type == null &&
          row.reference_id == null && row.description === `${item.description || item.category} (مرحّل من ${monthLabel})`));
      if (needsCopy) {
        const copied = await financeService.carryOverExpenses(selectedMonth, monthLabel);
        if (copied > 0) {
          await queryClient.invalidateQueries({ queryKey: financeQueryKeys.summary(uid, nextMonth) });
          sonnerToast.success(tr('financeCarryOverSuccess', { copied }));
        }
        refetch();
      }
    } catch {
      sonnerToast.error(tr('financeCarryOverError'), { description: tr('financeCarryOverRetry') });
    } finally {
      carryOverInFlight.current = false;
      setCarryingOver(false);
    }
  };
  const { permissions: treasuryPerms } = usePermissions('treasury');

  if (error && !loading) {
    return (
      <div className="space-y-4" dir={i18n.dir()}>
        <QueryErrorRetry
          error={error}
          onRetry={() => {
            refetch();
          }}
          title={tr('pageUiFinanceLoadError')}
        />
      </div>
    );
  }

  function renderMonthlyTransactions() {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* ── REVENUES ─────────────────────────────────── */}
        <FinanceTransactionSection
          type="revenue"
          total={revenue}
          loading={loading}
          items={revenueItems}
          editingId={editingId}
          editField={editField}
          editText={editText}
          setEditText={setEditText}
          setEditingId={setEditingId}
          startEdit={startEdit}
          saveEdit={saveEdit}
          onRequestDelete={setDeleteTarget}
          isDeleting={isDeleting}
          isSaving={isSaving}
          newItem={newRevenue}
          setNewItem={setNewRevenue}
          onAddRow={() => handleAddRow('revenue')}
        />
        <FinanceTransactionSection
          type="expense"
          total={expenses}
          loading={loading}
          items={expenseItems}
          editingId={editingId}
          editField={editField}
          editText={editText}
          setEditText={setEditText}
          setEditingId={setEditingId}
          startEdit={startEdit}
          saveEdit={saveEdit}
          onRequestDelete={setDeleteTarget}
          isDeleting={isDeleting}
          isSaving={isSaving}
          newItem={newExpense}
          setNewItem={setNewExpense}
          onAddRow={() => handleAddRow('expense')}
        />
      </div>
    );
  }

  return (
    <div className="space-y-5" dir={i18n.dir()}>
      <PageHeader
        breadcrumbs={[tr('pageUiHome'), tr('pageUiFinanceTitle')]}
        breadcrumbLabel={tr('pageUiBreadcrumb')}
        title={tr('pageUiFinanceTitle')}
        description={`${monthLabel} — ${tr(financeBalanceAppearance(balance).resultKey)}`}
        actions={
          <FinancePageActions
            monthLabel={monthLabel}
            syncSalaries={syncSalaries}
            isSyncing={isSyncing}
            handleCarryOver={handleCarryOver}
            carryingOver={carryingOver}
            expenseCount={expenseItems.length}
          />
        }
      />

      <Tabs defaultValue="monthly" className="w-full">
        <FinanceSectionTabs canViewTreasury={treasuryPerms.can_view} />

        <TabsContent value="monthly" className="mt-4 space-y-5">
          {/* ── Summary ────────────────────────────────────── */}
          <FinanceMonthlySummary
            revenue={revenue}
            expenses={expenses}
            balance={balance}
            revenueCount={revenueItems.length}
            expenseCount={expenseItems.length}
          />

          {/* ── Two Columns ────────────────────────────────── */}
          {renderMonthlyTransactions()}

          {/* ── Smart Recommendations ──────────────────────── */}
          <FinanceRecommendations
            loading={loading}
            revenue={revenue}
            expenses={expenses}
            balance={balance}
            platformStats={platformStats}
          />
        </TabsContent>

        <FinanceTreasuryPanels canViewTreasury={treasuryPerms.can_view} />
      </Tabs>
      <FinanceDeleteConfirmation
        deleteTarget={deleteTarget}
        isDeleting={isDeleting}
        setDeleteTarget={setDeleteTarget}
        confirmDelete={confirmDelete}
      />
    </div>
  );
}

function FinanceMonthlySummary({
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
        <div className="w-12 h-12 rounded-xl bg-emerald-100 dark:bg-emerald-950/40 flex items-center justify-center">
          <TrendingUp size={22} className="text-emerald-600" />
        </div>
        <div>
          <p className="text-[11px] text-muted-foreground">{tr('pageUiRevenue')}</p>
          <p className="text-2xl font-black text-foreground">
            {formatCurrency(revenue, tr('pageUiSar'))}
          </p>
          <p className="text-[10px] text-muted-foreground">
            {revenueCount} {tr('pageUiTransactions')}
          </p>
        </div>
      </div>
      <div
        data-summary-tone="destructive"
        className="summary-tone-card flex items-center gap-4 rounded-lg bg-card p-5 shadow-card"
      >
        <div className="w-12 h-12 rounded-xl bg-rose-100 dark:bg-rose-950/40 flex items-center justify-center">
          <TrendingDown size={22} className="text-rose-500" />
        </div>
        <div>
          <p className="text-[11px] text-muted-foreground">{tr('pageUiExpenses')}</p>
          <p className="text-2xl font-black text-foreground">
            {formatCurrency(expenses, tr('pageUiSar'))}
          </p>
          <p className="text-[10px] text-muted-foreground">
            {expenseCount} {tr('pageUiTransactions')}
          </p>
        </div>
      </div>
      <FinanceBalanceCard balance={balance} />
    </div>
  );
}

function financeBalanceAppearance(balance: number) {
  if (balance >= 0)
    return {
      tone: 'success',
      ring: 'ring-emerald-300 dark:ring-emerald-700',
      background: 'bg-emerald-100 dark:bg-emerald-950/40',
      icon: 'text-emerald-600',
      prefix: '+',
      statusKey: 'pageUiProfitable',
      resultKey: 'pageUiProfit',
    };
  return {
    tone: 'destructive',
    ring: 'ring-rose-300 dark:ring-rose-700',
    background: 'bg-rose-100 dark:bg-rose-950/40',
    icon: 'text-rose-500',
    prefix: '',
    statusKey: 'pageUiLosing',
    resultKey: 'pageUiLoss',
  };
}

function FinanceBalanceCard({ balance }: Readonly<{ balance: number }>) {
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
        <p className="text-[11px] text-muted-foreground">{tr('pageUiCurrentBalance')}</p>
        <p className="text-2xl font-black text-foreground">
          {appearance.prefix}
          {formatCurrency(balance, tr('pageUiSar'))}
        </p>
        <p className="text-[10px] font-semibold">{tr(appearance.statusKey)}</p>
      </div>
    </div>
  );
}

function FinanceDeleteConfirmation({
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

function FinanceDeleteDescription({
  deleteTarget,
}: Readonly<{ deleteTarget: FinanceTransaction | null }>) {
  const { t: tr } = useTranslation();
  return tr('pageUiDeleteTransactionDescription', {
    description: financeDeleteDescription(deleteTarget),
    amount: formatCurrency(deleteTarget?.amount ?? 0, tr('pageUiSar')),
  });
}

function FinancePageActions({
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
      <div className="inline-flex items-center rounded-xl bg-muted/40 px-3 py-1.5 border border-border/50 text-[11px] font-bold text-muted-foreground">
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

function FinanceSectionTabs({ canViewTreasury }: Readonly<{ canViewTreasury: boolean }>) {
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

function FinanceTreasuryPanels({ canViewTreasury }: Readonly<{ canViewTreasury: boolean }>) {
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

function FinanceRecommendations({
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

function FinanceTransactionSection({
  total,
  ...tableProps
}: Readonly<TransactionTableProps & { total: number }>) {
  const { t: tr } = useTranslation();
  const isRevenue = tableProps.type === 'revenue';
  const appearance = isRevenue
    ? {
        border: 'border-emerald-200/50 dark:border-emerald-800/30',
        header: 'bg-emerald-50/50 dark:bg-emerald-950/20',
        heading: 'text-emerald-700 dark:text-emerald-400',
        amount: 'text-emerald-600',
        title: 'pageUiRevenue',
        icon: Wallet,
      }
    : {
        border: 'border-rose-200/50 dark:border-rose-800/30',
        header: 'bg-rose-50/50 dark:bg-rose-950/20',
        heading: 'text-rose-600 dark:text-rose-400',
        amount: 'text-rose-500',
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

function financeDeleteDescription(transaction: FinanceTransaction | null): string | undefined {
  return transaction?.description || transaction?.category;
}

function transactionTableAppearance(type: TransactionType) {
  if (type === 'revenue')
    return {
      colorBg: 'bg-emerald-600 hover:bg-emerald-700',
      rowBorder:
        'border-emerald-200 dark:border-emerald-900 bg-emerald-50/30 dark:bg-emerald-950/10',
      emptyLabel: 'pageUiEmptyRevenue',
      descriptionLabel: 'pageUiRevenueDescription',
    };
  return {
    colorBg: 'bg-rose-500 hover:bg-rose-600',
    rowBorder: 'border-rose-200 dark:border-rose-900 bg-rose-50/30 dark:bg-rose-950/10',
    emptyLabel: 'pageUiEmptyExpenses',
    descriptionLabel: 'pageUiExpenseDescription',
  };
}

function FinanceTransactionRow(
  props: Readonly<
    Pick<
      TableProps,
      | 'editingId'
      | 'editField'
      | 'editText'
      | 'setEditText'
      | 'setEditingId'
      | 'startEdit'
      | 'saveEdit'
      | 'onRequestDelete'
      | 'isDeleting'
    > & { type: TransactionType; transaction: FinanceTransaction }
  >,
) {
  const { t: tr, i18n } = useTranslation();
  const {
    transaction,
    type,
    editingId,
    editField,
    editText,
    setEditText,
    setEditingId,
    startEdit,
    saveEdit,
    onRequestDelete,
    isDeleting,
  } = props;
  const isRev = type === 'revenue';
  const colorText = isRev ? 'text-emerald-600' : 'text-rose-500';
  const descriptionLabel = transaction.description || transaction.category;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      (e.target as HTMLInputElement).blur();
    } else if (e.key === 'Escape') {
      setEditingId(null);
    }
  };
  function renderTransactionActions() {
    return (
      <td className="ta-td">
        {transaction.is_auto && isRev ? (
          <Lock size={12} className="mx-auto text-muted-foreground/40" />
        ) : (
          <Button
            variant="ghost"
            aria-label={tr('pageUiDelete')}
            type="button"
            onClick={() => onRequestDelete(transaction)}
            disabled={isDeleting}
            className="p-1 rounded hover:bg-destructive/10 text-destructive/60 hover:text-destructive"
          >
            <Trash2 size={13} className="text-destructive" />
          </Button>
        )}
      </td>
    );
  }

  function renderTransactionAmount() {
    return (
      <td className={`px-3 py-2.5 text-center font-bold ${colorText}`}>
        {editingId === transaction.id && editField === 'amount' ? (
          <Input
            ref={focusInlineEditor}
            type="number"
            min="0"
            value={editText}
            onChange={(e) => setEditText(e.target.value)}
            onBlur={() => {
              saveEdit(transaction.id);
            }}
            onKeyDown={handleKeyDown}
            className="h-7 text-sm text-center font-bold"
          />
        ) : (
          <Button
            variant="ghost"
            type="button"
            className="cursor-pointer hover:opacity-70"
            onClick={() => startEdit(transaction.id, 'amount', String(transaction.amount))}
          >
            {formatCurrency(transaction.amount, tr('pageUiSar'))}
          </Button>
        )}
      </td>
    );
  }

  function renderTransactionDescription() {
    function renderAutomaticTransactionHint() {
      return (
        <span title={tr('pageUiAutoSyncHint')}>
          <RefreshCw size={11} className="inline text-muted-foreground ms-1.5" aria-hidden />
        </span>
      );
    }

    return (
      <td className="ta-td text-foreground">
        {editingId === transaction.id && editField === 'description' ? (
          <Input
            ref={focusInlineEditor}
            value={editText}
            onChange={(e) => setEditText(e.target.value)}
            onBlur={() => {
              saveEdit(transaction.id);
            }}
            onKeyDown={handleKeyDown}
            className="h-7 text-sm"
            dir={i18n.dir()}
          />
        ) : (
          <Button
            variant="ghost"
            type="button"
            className="cursor-pointer hover:text-primary"
            onClick={() => startEdit(transaction.id, 'description', descriptionLabel)}
          >
            {descriptionLabel}
            {transaction.is_auto && !isRev && renderAutomaticTransactionHint()}
          </Button>
        )}
      </td>
    );
  }

  return (
    <tr key={transaction.id} className="border-t border-border/20 hover:bg-muted/10">
      {renderTransactionAmount()}
      {renderTransactionDescription()}
      {renderTransactionActions()}
    </tr>
  );
}
