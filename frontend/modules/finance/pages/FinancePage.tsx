import { useTranslation } from 'react-i18next';
import { formatCurrency, formatNumber } from '@shared/lib/formatters';

import type React from 'react';
import { useState, type Dispatch, type SetStateAction } from 'react';
import { format } from 'date-fns';
import { ar, enUS } from 'date-fns/locale';
import { Plus, Trash2, RefreshCw, Calendar, Lock, TrendingUp, TrendingDown, Wallet, Copy, Lightbulb, BarChart3 } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel } from '@shared/components/ui/alert-dialog';
import { useTemporalContext } from '@app/providers/TemporalContext';
import { QueryErrorRetry } from '@shared/components/QueryErrorRetry';
import { useFinance } from '@modules/finance/hooks/useFinance';
import type { FinanceTransaction, TransactionType } from '@services/financeService';
import { usePermissions } from '@shared/hooks/usePermissions';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@shared/components/ui/tabs';
import { TreasuryTab } from '../components/TreasuryTab';
import { TreasurySettingsTab } from '../components/TreasurySettingsTab';
import { TreasuryCategorySummaryTab } from '../components/TreasuryCategorySummaryTab';
import { PageHeader } from '@shared/components/layout/PageScaffold';

/* ── Smart Recommendations sub-component ─────────────────────── */
function PlatformProfitCard({ p }: Readonly<{ p: { name: string; revenue: number; salary: number; orders: number } }>) {
  const { t: tr } = useTranslation();
  const profit = p.revenue - p.salary;
  const isProfitable = profit > 0;
  const marginPct = p.revenue > 0 ? ((profit / p.revenue) * 100).toFixed(0) : '0';
  return (
    <div className={`rounded-lg border p-4 ${isProfitable ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/10' : 'border-rose-200 dark:border-rose-800 bg-rose-50/50 dark:bg-rose-950/10'}`}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <span className="text-base font-bold text-foreground">{p.name}</span>
        <span className={`flex items-center gap-1 rounded-full px-3 py-1 text-sm font-bold ${isProfitable ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900 dark:text-emerald-300' : 'bg-rose-100 text-rose-700 dark:bg-rose-900 dark:text-rose-300'}`}>
          {isProfitable ? <TrendingUp size={14} aria-hidden /> : <TrendingDown size={14} aria-hidden />}
          {isProfitable ? tr('pageUiProfitPercent', { percent: marginPct }) : tr('pageUiLoss')}
        </span>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <div className="rounded-lg bg-background/70 px-3 py-2">
          <p className="text-sm font-medium text-muted-foreground">{tr('pageUiRevenue')}</p>
          <p className="mt-1 text-lg font-bold text-emerald-600">{p.revenue > 0 ? formatCurrency(p.revenue, tr('pageUiSar')) : '—'}</p>
        </div>
        <div className="rounded-lg bg-background/70 px-3 py-2">
          <p className="text-sm font-medium text-muted-foreground">{tr('pageUiSalaries')}</p>
          <p className="mt-1 text-lg font-bold text-rose-500">{p.salary > 0 ? formatCurrency(p.salary, tr('pageUiSar')) : '—'}</p>
        </div>
        <div className="rounded-lg bg-background/70 px-3 py-2">
          <p className="text-sm font-medium text-muted-foreground">{tr('pageUiDifference')}</p>
          <p className={`mt-1 text-lg font-bold ${isProfitable ? 'text-emerald-600' : 'text-rose-500'}`}>
            {profit > 0 ? '+' : ''}{formatCurrency(profit, tr('pageUiSar'))}
          </p>
        </div>
      </div>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">
        {formatNumber(p.orders)} {tr('pageUiOrders')}
        {p.revenue > 0 && p.orders > 0 && tr('pageUiAverageOrderRevenue', { amount: formatCurrency(p.revenue / p.orders, tr('pageUiSar')) })}
        {p.salary > 0 && p.orders > 0 && tr('pageUiSalaryPerOrder', { amount: formatCurrency(p.salary / p.orders, tr('pageUiSar')) })}
      </p>
    </div>
  );
}

function SmartRecommendations({
  revenue, expenses, balance, platformStats,
}: Readonly<{
  revenue: number; expenses: number; balance: number;
  platformStats: { platforms: { name: string; revenue: number; salary: number; orders: number }[] } | null;
}>) {
  const { t: tr } = useTranslation();
  const profitable = platformStats?.platforms.filter(p => p.revenue > p.salary) ?? [];
  const losing = platformStats?.platforms.filter(p => p.revenue > 0 && p.revenue <= p.salary) ?? [];
  const profitMargin = revenue > 0 ? ((balance / revenue) * 100).toFixed(0) : '0';

  return (
    <div className="rounded-lg border border-primary/20 bg-card p-5 shadow-card">
      <h3 className="mb-3 flex items-center gap-2 text-base font-bold text-foreground">
        <Lightbulb size={18} className="text-amber-500" />
        <span>{tr('pageUiSmartRecommendations')}</span>
      </h3>
      <div className="space-y-2.5">
        {platformStats && platformStats.platforms.length > 0 && (
          <div className="bg-primary/5 rounded-lg px-4 py-3">
            <p className="mb-3 text-base font-bold text-foreground flex items-center gap-2">
              <BarChart3 size={16} className="text-primary" />
              <span>{tr('pageUiPlatformAnalysis')}</span>
            </p>
            <div className="space-y-3">
              {platformStats.platforms.map(p => (
                <PlatformProfitCard key={p.name} p={p} />
              ))}
            </div>
            {platformStats.platforms.some(p => p.revenue > 0) && (
              <p className="flex items-start gap-1.5 text-xs text-muted-foreground mt-3 bg-muted/30 rounded-lg px-3 py-2">
                <Lightbulb size={13} className="mt-0.5 flex-shrink-0 text-amber-500" aria-hidden />
                <span>
                  <strong>{tr('pageUiAdvice')}</strong>{' '}
                  {losing.length > 0
                    ? tr('pageUiPlatformAdvice', { platform: profitable[0]?.name ?? tr('pageUiProfitablePlatforms'), losing: losing.map(l => l.name).join(tr('pageUiAndSeparator')) })
                    : tr('pageUiAllProfitable')}
                </span>
              </p>
            )}
          </div>
        )}
        {balance < 0 && (
          <div className="flex items-start gap-2 bg-rose-50 dark:bg-rose-950/20 rounded-lg px-3 py-2.5">
            <TrendingDown size={18} className="text-rose-500 flex-shrink-0 mt-0.5" aria-hidden />
            <div>
              <p className="text-sm font-semibold text-rose-600">{tr('pageUiMonthlyLoss', { amount: formatCurrency(Math.abs(balance), tr('pageUiSar')) })}</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {platformStats && platformStats.platforms.length > 0
                  ? tr('pageUiIncreasePlatformOrders', { platform: platformStats.platforms[0].name })
                  : tr('pageUiIncreaseRevenue')}
              </p>
            </div>
          </div>
        )}
        {balance >= 0 && balance >= expenses * 0.3 && (
          <div className="flex items-start gap-2 bg-emerald-50 dark:bg-emerald-950/20 rounded-lg px-3 py-2.5">
            <TrendingUp size={18} className="text-emerald-500 flex-shrink-0 mt-0.5" aria-hidden />
            <div>
              <p className="text-sm font-semibold text-emerald-600">{tr('pageUiExcellentMargin', { percent: profitMargin })}</p>
              <p className="text-xs text-muted-foreground mt-0.5">{tr('pageUiKeepPerformance')}</p>
            </div>
          </div>
        )}
      </div>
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
  const { type, loading, items, editingId, editField, editText, setEditText, setEditingId, startEdit, saveEdit, onRequestDelete, isDeleting, isSaving, newItem, setNewItem, onAddRow } = props;
  
  const isRev = type === 'revenue';
  const colorText = isRev ? 'text-emerald-600' : 'text-rose-500';
  const colorBg = isRev ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-500 hover:bg-rose-600';
  const rowBorder = isRev ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/30 dark:bg-emerald-950/10' : 'border-rose-200 dark:border-rose-900 bg-rose-50/30 dark:bg-rose-950/10';
  const emptyText = isRev ? tr('pageUiEmptyRevenue') : tr('pageUiEmptyExpenses');
  const descPlaceholder = isRev ? tr('pageUiRevenueDescription') : tr('pageUiExpenseDescription');

  return (
    <div className="w-full overflow-x-auto">
      <table className="data-table w-full min-w-[300px] text-sm">
      <thead>
        <tr className="bg-muted/30">
          <th className="ta-th text-[11px] w-36">{tr('pageUiAmountSar')}</th>
          <th className="ta-th text-start text-[11px]">{tr('pageUiDescription')}</th>
          <th className="ta-th w-10"></th>
        </tr>
      </thead>
      <tbody>
        {loading && (
          <tr><td colSpan={3} className="ta-td text-muted-foreground">{tr('pageUiLoading')}</td></tr>
        )}
        {!loading && items.length === 0 && (
          <tr><td colSpan={3} className="ta-td text-muted-foreground">{emptyText}</td></tr>
        )}
        {!loading && items.length > 0 && (
          [...items].sort((a, b) => b.date.localeCompare(a.date)).map(t => {
            const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
              if (e.key === 'Enter') { (e.target as HTMLInputElement).blur(); }
              else if (e.key === 'Escape') { setEditingId(null); }
            };
            return (
              <tr key={t.id} className="border-t border-border/20 hover:bg-muted/10">
                <td className={`px-3 py-2.5 text-center font-bold ${colorText}`}>
                  {editingId === t.id && editField === 'amount' ? (
                    <Input autoFocus type="number" min="0" value={editText} onChange={e => setEditText(e.target.value)}
                      onBlur={() => { saveEdit(t.id); }} onKeyDown={handleKeyDown}
                      className="h-7 text-sm text-center font-bold" />
                  ) : (
                    <Button variant="ghost" type="button" className="cursor-pointer hover:opacity-70" onClick={() => startEdit(t.id, 'amount', String(t.amount))}>
                      {formatCurrency(t.amount, tr('pageUiSar'))}
                    </Button>
                  )}
                </td>
                <td className="ta-td text-foreground">
                  {editingId === t.id && editField === 'description' ? (
                    <Input autoFocus value={editText} onChange={e => setEditText(e.target.value)}
                      onBlur={() => { saveEdit(t.id); }} onKeyDown={handleKeyDown}
                      className="h-7 text-sm" dir={i18n.dir()} />
                  ) : (
                    <Button variant="ghost" type="button" className="cursor-pointer hover:text-primary" onClick={() => startEdit(t.id, 'description', t.description || t.category)}>
                      {t.description || t.category}
                      {t.is_auto && !isRev && (
                        <span title={tr('pageUiAutoSyncHint')}>
                          <RefreshCw size={11} className="inline text-muted-foreground ms-1.5" aria-hidden />
                        </span>
                      )}
                    </Button>
                  )}
                </td>
                <td className="ta-td">
                  {t.is_auto && isRev ? <Lock size={12} className="mx-auto text-muted-foreground/40" /> : (
                    <Button variant="ghost" aria-label={tr('pageUiDelete')} type="button" onClick={() => onRequestDelete(t)} disabled={isDeleting} className="p-1 rounded hover:bg-destructive/10 text-destructive/60 hover:text-destructive"><Trash2 size={13} className="text-destructive" /></Button>
                  )}
                </td>
              </tr>
            );
          })
        )}
        <tr className={`border-t-2 ${rowBorder}`}>
          <td className="ta-td">
            <Input type="number" min="0" step="0.01" placeholder="0" value={newItem.amount} onChange={e => setNewItem(r => ({ ...r, amount: e.target.value }))} className="h-9 text-sm text-center font-bold w-full" />
          </td>
          <td className="ta-td">
            <Input placeholder={descPlaceholder} value={newItem.description} onChange={e => setNewItem(r => ({ ...r, description: e.target.value }))} className="h-9 text-sm w-full" dir={i18n.dir()} />
          </td>
          <td className="ta-td">
            <Button size="sm" aria-label={isRev ? tr('pageUiAddRevenue') : tr('pageUiAddExpense')} onClick={onAddRow} disabled={isSaving || !newItem.amount} className={`h-9 w-9 p-0 text-white ${colorBg}`}>
              <Plus size={16} />
            </Button>
          </td>
        </tr>
      </tbody>
    </table>
    </div>
  );
}

export default function FinancePage() {
  const { t: tr, i18n } = useTranslation();
  const { selectedMonth } = useTemporalContext();
  const {
    loading, error, refetch,
    revenue, expenses, balance,
    revenueItems, expenseItems,
    createTransaction, deleteTransaction, syncSalaries, updateTransaction,
    isSaving, isDeleting, isSyncing,
    platformStats,
  } = useFinance();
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
      if (num > 0) await updateTransaction({ id, amount: num });
    } else {
      await updateTransaction({ id, description: editText });
    }
    setEditingId(null);
  };

  const monthLabel = format(new Date(`${selectedMonth}-01`), 'MMMM yyyy', { locale: i18n.resolvedLanguage === 'en' ? enUS : ar });
  const [newRevenue, setNewRevenue] = useState({ amount: '', description: '' });
  const [newExpense, setNewExpense] = useState({ amount: '', description: '' });
  const [carryingOver, setCarryingOver] = useState(false);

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
    if (expenseItems.length === 0) return;
    setCarryingOver(true);
    try {
      const [y, m] = selectedMonth.split('-').map(Number);
      const nextMonth = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
      for (const item of expenseItems) {
        if (item.is_auto) continue;
        await createTransaction({
          type: 'expense',
          category: item.category,
          description: `${item.description || item.category} (مرحّل من ${monthLabel})`,
          amount: item.amount,
          month_year: nextMonth,
          date: `${nextMonth}-01`,
        });
      }
    } finally {
      setCarryingOver(false);
    }
  };
  const { permissions: treasuryPerms } = usePermissions('treasury');

  if (error && !loading) {
    return <div className="space-y-4" dir={i18n.dir()}><QueryErrorRetry error={error} onRetry={() => { refetch(); }} title={tr('pageUiFinanceLoadError')} /></div>;
  }

  return (
    <div className="space-y-5" dir={i18n.dir()}>
      <PageHeader
        breadcrumbs={[tr('pageUiHome'), tr('pageUiFinanceTitle')]}
        breadcrumbLabel={tr('pageUiBreadcrumb')}
        title={tr('pageUiFinanceTitle')}
        description={`${monthLabel} — ${balance >= 0 ? tr('pageUiProfit') : tr('pageUiLoss')}`}
        actions={(
          <>
          <div className="inline-flex items-center rounded-xl bg-muted/40 px-3 py-1.5 border border-border/50 text-[11px] font-bold text-muted-foreground">
            <Calendar size={13} className="me-1.5 text-primary/70" />{monthLabel}
          </div>
          <Button variant="outline" size="sm" onClick={() => { syncSalaries(); }} disabled={isSyncing} className="gap-1.5 h-8 text-xs">
            <RefreshCw size={13} className={isSyncing ? 'animate-spin' : ''} /> {tr('pageUiSyncSalaries')}
          </Button>
          <Button variant="outline" size="sm" onClick={handleCarryOver} disabled={carryingOver || expenseItems.length === 0} className="gap-1.5 h-8 text-xs">
            <Copy size={13} /> {tr('pageUiCarryExpenses')}
          </Button>
          </>
        )}
      />

      <Tabs defaultValue="monthly" className="w-full">
        <div className="w-full overflow-x-auto pb-2 scrollbar-hide">
          <TabsList className="bg-muted inline-flex min-w-max h-auto p-1">
            <TabsTrigger value="monthly">{tr('pageUiMonthlyAnalysis')}</TabsTrigger>
            {treasuryPerms.can_view && <TabsTrigger value="treasury">{tr('pageUiTreasury')}</TabsTrigger>}
            <TabsTrigger value="category-summary">{tr('pageUiCategorySummary')}</TabsTrigger>
            {treasuryPerms.can_view && <TabsTrigger value="settings">{tr('pageUiAccountSettings')}</TabsTrigger>}
          </TabsList>
        </div>

        <TabsContent value="monthly" className="mt-4 space-y-5">
          {/* ── Summary ────────────────────────────────────── */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div data-summary-tone="success" className="summary-tone-card flex items-center gap-4 rounded-lg bg-card p-5 shadow-card">
          <div className="w-12 h-12 rounded-xl bg-emerald-100 dark:bg-emerald-950/40 flex items-center justify-center"><TrendingUp size={22} className="text-emerald-600" /></div>
          <div>
            <p className="text-[11px] text-muted-foreground">{tr('pageUiRevenue')}</p>
            <p className="text-2xl font-black text-foreground">{formatCurrency(revenue, tr('pageUiSar'))}</p>
            <p className="text-[10px] text-muted-foreground">{revenueItems.length} {tr('pageUiTransactions')}</p>
          </div>
        </div>
        <div data-summary-tone="destructive" className="summary-tone-card flex items-center gap-4 rounded-lg bg-card p-5 shadow-card">
          <div className="w-12 h-12 rounded-xl bg-rose-100 dark:bg-rose-950/40 flex items-center justify-center"><TrendingDown size={22} className="text-rose-500" /></div>
          <div>
            <p className="text-[11px] text-muted-foreground">{tr('pageUiExpenses')}</p>
            <p className="text-2xl font-black text-foreground">{formatCurrency(expenses, tr('pageUiSar'))}</p>
            <p className="text-[10px] text-muted-foreground">{expenseItems.length} {tr('pageUiTransactions')}</p>
          </div>
        </div>
        <div data-summary-tone={balance >= 0 ? 'success' : 'destructive'} className={`summary-tone-card flex items-center gap-4 rounded-lg bg-card p-5 shadow-card ring-2 ${balance >= 0 ? 'ring-emerald-300 dark:ring-emerald-700' : 'ring-rose-300 dark:ring-rose-700'}`}>
          <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${balance >= 0 ? 'bg-emerald-100 dark:bg-emerald-950/40' : 'bg-rose-100 dark:bg-rose-950/40'}`}>
            <Wallet size={22} className={balance >= 0 ? 'text-emerald-600' : 'text-rose-500'} />
          </div>
          <div>
            <p className="text-[11px] text-muted-foreground">{tr('pageUiCurrentBalance')}</p>
            <p className="text-2xl font-black text-foreground">
              {balance >= 0 ? '+' : ''}{formatCurrency(balance, tr('pageUiSar'))}
            </p>
            <p className="text-[10px] font-semibold">{balance >= 0 ? tr('pageUiProfitable') : tr('pageUiLosing')}</p>
          </div>
        </div>
      </div>

      {/* ── Two Columns ────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">

        {/* ── REVENUES ─────────────────────────────────── */}
        <div className="overflow-hidden rounded-lg border border-emerald-200/50 bg-card shadow-card dark:border-emerald-800/30">
          <div className="px-4 py-3 border-b border-border/50 bg-emerald-50/50 dark:bg-emerald-950/20 flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-emerald-700 dark:text-emerald-400"><Wallet size={14} aria-hidden /> {tr('pageUiRevenue')}</h3>
            <span className="text-xs text-emerald-600 font-bold">{formatCurrency(revenue, tr('pageUiSar'))}</span>
          </div>
          <TransactionTable
            type="revenue"
            loading={loading} items={revenueItems} editingId={editingId} editField={editField}
            editText={editText} setEditText={setEditText} setEditingId={setEditingId}
            startEdit={startEdit} saveEdit={saveEdit} onRequestDelete={setDeleteTarget}
            isDeleting={isDeleting} isSaving={isSaving} newItem={newRevenue}
            setNewItem={setNewRevenue} onAddRow={() => handleAddRow('revenue')}
          />
        </div>

        {/* ── EXPENSES ─────────────────────────────────── */}
        <div className="overflow-hidden rounded-lg border border-rose-200/50 bg-card shadow-card dark:border-rose-800/30">
          <div className="px-4 py-3 border-b border-border/50 bg-rose-50/50 dark:bg-rose-950/20 flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-rose-600 dark:text-rose-400"><TrendingDown size={14} aria-hidden /> {tr('pageUiExpenses')}</h3>
            <span className="text-xs text-rose-500 font-bold">{formatCurrency(expenses, tr('pageUiSar'))}</span>
          </div>
          <TransactionTable
            type="expense"
            loading={loading} items={expenseItems} editingId={editingId} editField={editField}
            editText={editText} setEditText={setEditText} setEditingId={setEditingId}
            startEdit={startEdit} saveEdit={saveEdit} onRequestDelete={setDeleteTarget}
            isDeleting={isDeleting} isSaving={isSaving} newItem={newExpense}
            setNewItem={setNewExpense} onAddRow={() => handleAddRow('expense')}
          />
        </div>
      </div>

      {/* ── Smart Recommendations ──────────────────────── */}
      {!loading && (revenue > 0 || expenses > 0) && (
        <SmartRecommendations revenue={revenue} expenses={expenses} balance={balance} platformStats={platformStats} />
      )}
      </TabsContent>

        {treasuryPerms.can_view && (
          <TabsContent value="treasury">
            <TreasuryTab />
          </TabsContent>
        )}

        <TabsContent value="category-summary">
          <TreasuryCategorySummaryTab />
        </TabsContent>

        {treasuryPerms.can_view && (
          <TabsContent value="settings">
            <TreasurySettingsTab />
          </TabsContent>
        )}
      </Tabs>
      <AlertDialog open={deleteTarget !== null} onOpenChange={open => { if (!open && !isDeleting) setDeleteTarget(null); }}>
        <AlertDialogContent dir={i18n.dir()}>
          <AlertDialogHeader>
            <AlertDialogTitle>{tr('pageUiDeleteTransaction')}</AlertDialogTitle>
            <AlertDialogDescription>
              {tr('pageUiDeleteTransactionDescription', { description: deleteTarget?.description || deleteTarget?.category, amount: formatCurrency(deleteTarget?.amount ?? 0, tr('pageUiSar')) })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>{tr('pageUiCancel')}</AlertDialogCancel>
            <Button variant="destructive" disabled={isDeleting} onClick={() => { void confirmDelete(); }}>
              {isDeleting ? tr('pageUiDeleting') : tr('pageUiConfirmDelete')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
