import { formatCurrency, formatNumber } from '@shared/lib/formatters';

import type React from 'react';
import { useState, type Dispatch, type SetStateAction } from 'react';
import { format } from 'date-fns';
import { ar } from 'date-fns/locale';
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
  const profit = p.revenue - p.salary;
  const isProfitable = profit > 0;
  const marginPct = p.revenue > 0 ? ((profit / p.revenue) * 100).toFixed(0) : '0';
  return (
    <div className={`rounded-lg border p-4 ${isProfitable ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/10' : 'border-rose-200 dark:border-rose-800 bg-rose-50/50 dark:bg-rose-950/10'}`}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <span className="text-base font-bold text-foreground">{p.name}</span>
        <span className={`flex items-center gap-1 rounded-full px-3 py-1 text-sm font-bold ${isProfitable ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900 dark:text-emerald-300' : 'bg-rose-100 text-rose-700 dark:bg-rose-900 dark:text-rose-300'}`}>
          {isProfitable ? <TrendingUp size={14} aria-hidden /> : <TrendingDown size={14} aria-hidden />}
          {isProfitable ? `ربح ${marginPct}%` : 'خسارة'}
        </span>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <div className="rounded-lg bg-background/70 px-3 py-2">
          <p className="text-sm font-medium text-muted-foreground">الإيرادات</p>
          <p className="mt-1 text-lg font-bold text-emerald-600">{p.revenue > 0 ? formatCurrency(p.revenue) : '—'}</p>
        </div>
        <div className="rounded-lg bg-background/70 px-3 py-2">
          <p className="text-sm font-medium text-muted-foreground">الرواتب</p>
          <p className="mt-1 text-lg font-bold text-rose-500">{p.salary > 0 ? formatCurrency(p.salary) : '—'}</p>
        </div>
        <div className="rounded-lg bg-background/70 px-3 py-2">
          <p className="text-sm font-medium text-muted-foreground">الفرق</p>
          <p className={`mt-1 text-lg font-bold ${isProfitable ? 'text-emerald-600' : 'text-rose-500'}`}>
            {profit > 0 ? '+' : ''}{formatCurrency(profit)}
          </p>
        </div>
      </div>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">
        {formatNumber(p.orders)} طلب
        {p.revenue > 0 && p.orders > 0 && ` • متوسط الإيراد/طلب: ${formatCurrency((p.revenue / p.orders))}`}
        {p.salary > 0 && p.orders > 0 && ` • تكلفة الراتب/طلب: ${formatCurrency((p.salary / p.orders))}`}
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
  const profitable = platformStats?.platforms.filter(p => p.revenue > p.salary) ?? [];
  const losing = platformStats?.platforms.filter(p => p.revenue > 0 && p.revenue <= p.salary) ?? [];
  const profitMargin = revenue > 0 ? ((balance / revenue) * 100).toFixed(0) : '0';

  return (
    <div className="rounded-lg border border-primary/20 bg-card p-5 shadow-card">
      <h3 className="mb-3 flex items-center gap-2 text-base font-bold text-foreground">
        <Lightbulb size={18} className="text-amber-500" />
        <span>توصيات ذكية</span>
      </h3>
      <div className="space-y-2.5">
        {platformStats && platformStats.platforms.length > 0 && (
          <div className="bg-primary/5 rounded-lg px-4 py-3">
            <p className="mb-3 text-base font-bold text-foreground flex items-center gap-2">
              <BarChart3 size={16} className="text-primary" />
              <span>تحليل كل منصة: إيرادات مقابل رواتب</span>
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
                  <strong>نصيحة:</strong>{' '}
                  {losing.length > 0
                    ? `ركّز على ${profitable[0]?.name ?? 'المنصات الرابحة'} وراجع تكاليف ${losing.map(l => l.name).join(' و ')}`
                    : 'كل المنصات رابحة — استمر وزد الطلبات'}
                </span>
              </p>
            )}
          </div>
        )}
        {balance < 0 && (
          <div className="flex items-start gap-2 bg-rose-50 dark:bg-rose-950/20 rounded-lg px-3 py-2.5">
            <TrendingDown size={18} className="text-rose-500 flex-shrink-0 mt-0.5" aria-hidden />
            <div>
              <p className="text-sm font-semibold text-rose-600">أنت خسران {formatCurrency(Math.abs(balance))} هذا الشهر</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {platformStats && platformStats.platforms.length > 0
                  ? `ركّز على زيادة طلبات ${platformStats.platforms[0].name} أو قلل المصاريف غير الضرورية`
                  : 'حاول زيادة الإيرادات أو تقليل المصاريف'}
              </p>
            </div>
          </div>
        )}
        {balance >= 0 && balance >= expenses * 0.3 && (
          <div className="flex items-start gap-2 bg-emerald-50 dark:bg-emerald-950/20 rounded-lg px-3 py-2.5">
            <TrendingUp size={18} className="text-emerald-500 flex-shrink-0 mt-0.5" aria-hidden />
            <div>
              <p className="text-sm font-semibold text-emerald-600">أداء ممتاز! هامش ربح {profitMargin}%</p>
              <p className="text-xs text-muted-foreground mt-0.5">استمر على هذا الأداء</p>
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
  const { type, loading, items, editingId, editField, editText, setEditText, setEditingId, startEdit, saveEdit, onRequestDelete, isDeleting, isSaving, newItem, setNewItem, onAddRow } = props;
  
  const isRev = type === 'revenue';
  const colorText = isRev ? 'text-emerald-600' : 'text-rose-500';
  const colorBg = isRev ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-500 hover:bg-rose-600';
  const rowBorder = isRev ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/30 dark:bg-emerald-950/10' : 'border-rose-200 dark:border-rose-900 bg-rose-50/30 dark:bg-rose-950/10';
  const emptyText = isRev ? 'لا توجد إيرادات — أضف من الأسفل' : 'لا توجد مصاريف — أضف من الأسفل أو اضغط مزامنة الرواتب';
  const descPlaceholder = isRev ? 'وصف الإيراد...' : 'وصف المصروف...';

  return (
    <div className="w-full overflow-x-auto">
      <table className="data-table w-full min-w-[300px] text-sm">
      <thead>
        <tr className="bg-muted/30">
          <th className="ta-th text-[11px] w-36">المبلغ (ر.س)</th>
          <th className="ta-th text-start text-[11px]">الوصف</th>
          <th className="ta-th w-10"></th>
        </tr>
      </thead>
      <tbody>
        {loading && (
          <tr><td colSpan={3} className="ta-td text-muted-foreground">جاري التحميل...</td></tr>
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
                      {formatCurrency(t.amount)}
                    </Button>
                  )}
                </td>
                <td className="ta-td text-foreground">
                  {editingId === t.id && editField === 'description' ? (
                    <Input autoFocus value={editText} onChange={e => setEditText(e.target.value)}
                      onBlur={() => { saveEdit(t.id); }} onKeyDown={handleKeyDown}
                      className="h-7 text-sm" dir="rtl" />
                  ) : (
                    <Button variant="ghost" type="button" className="cursor-pointer hover:text-primary" onClick={() => startEdit(t.id, 'description', t.description || t.category)}>
                      {t.description || t.category}
                      {t.is_auto && !isRev && (
                        <span title="هذا السجل يتم مزامنته تلقائياً، ولكن يمكنك تعديله. عند إعادة المزامنة سيتم استرجاع القيمة التلقائية.">
                          <RefreshCw size={11} className="inline text-muted-foreground ms-1.5" aria-hidden />
                        </span>
                      )}
                    </Button>
                  )}
                </td>
                <td className="ta-td">
                  {t.is_auto && isRev ? <Lock size={12} className="mx-auto text-muted-foreground/40" /> : (
                    <Button variant="ghost" aria-label="حذف" type="button" onClick={() => onRequestDelete(t)} disabled={isDeleting} className="p-1 rounded hover:bg-destructive/10 text-destructive/60 hover:text-destructive"><Trash2 size={13} className="text-destructive" /></Button>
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
            <Input placeholder={descPlaceholder} value={newItem.description} onChange={e => setNewItem(r => ({ ...r, description: e.target.value }))} className="h-9 text-sm w-full" dir="rtl" />
          </td>
          <td className="ta-td">
            <Button size="sm" aria-label={isRev ? 'إضافة إيراد' : 'إضافة مصروف'} onClick={onAddRow} disabled={isSaving || !newItem.amount} className={`h-9 w-9 p-0 text-white ${colorBg}`}>
              <Plus size={16} />
            </Button>
          </td>
        </tr>
      </tbody>
    </table>
    </div>
  );
}

const BALANCE_PRESENTATION = {
  profit: { tone: 'success', ring: 'ring-emerald-300 dark:ring-emerald-700', background: 'bg-emerald-100 dark:bg-emerald-950/40', icon: 'text-emerald-600', prefix: '+', label: 'كسبان', description: 'ربح' },
  loss: { tone: 'destructive', ring: 'ring-rose-300 dark:ring-rose-700', background: 'bg-rose-100 dark:bg-rose-950/40', icon: 'text-rose-500', prefix: '', label: 'خسران', description: 'خسارة' },
};

function deletionDescription(transaction: FinanceTransaction | null): string {
  if (!transaction) return '';
  const label = transaction.description || transaction.category;
  return `سيتم حذف «${label}» بقيمة ${formatCurrency(transaction.amount)}. لا يمكن التراجع عن الحذف.`;
}

function FinanceDeleteConfirmation({ transaction, isDeleting, onCancel, onConfirm }: Readonly<{ transaction: FinanceTransaction | null; isDeleting: boolean; onCancel: () => void; onConfirm: () => Promise<void> }>) {
  return (
    <AlertDialog open={transaction !== null} onOpenChange={open => { if (!open && !isDeleting) onCancel(); }}>
      <AlertDialogContent dir="rtl">
        <AlertDialogHeader>
          <AlertDialogTitle>حذف الحركة المالية؟</AlertDialogTitle>
          <AlertDialogDescription>{deletionDescription(transaction)}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isDeleting}>إلغاء</AlertDialogCancel>
          <Button variant="destructive" disabled={isDeleting} onClick={onConfirm}>
            {isDeleting ? 'جارٍ الحذف…' : 'تأكيد الحذف'}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function hasRecommendationData(loading: boolean, revenue: number, expenses: number): boolean {
  return !loading && (revenue > 0 || expenses > 0);
}

function FinancePageActions({ monthLabel, isSyncing, carryingOver, expenseCount, syncSalaries, handleCarryOver }: Readonly<{ monthLabel: string; isSyncing: boolean; carryingOver: boolean; expenseCount: number; syncSalaries: () => Promise<void>; handleCarryOver: () => Promise<void> }>) {
  return (
    <>
      <div className="inline-flex items-center rounded-xl bg-muted/40 px-3 py-1.5 border border-border/50 text-[11px] font-bold text-muted-foreground">
        <Calendar size={13} className="me-1.5 text-primary/70" />{monthLabel}
      </div>
      <Button variant="outline" size="sm" onClick={() => { syncSalaries(); }} disabled={isSyncing} className="gap-1.5 h-8 text-xs">
        <RefreshCw size={13} className={isSyncing ? 'animate-spin' : ''} /> مزامنة الرواتب
      </Button>
      <Button variant="outline" size="sm" onClick={handleCarryOver} disabled={carryingOver || expenseCount === 0} className="gap-1.5 h-8 text-xs">
        <Copy size={13} /> ترحيل المصاريف للشهر التالي
      </Button>
    </>
  );
}

export default function FinancePage() {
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

  const monthLabel = format(new Date(`${selectedMonth}-01`), 'MMMM yyyy', { locale: ar });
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
  const balancePresentation = balance >= 0 ? BALANCE_PRESENTATION.profit : BALANCE_PRESENTATION.loss;
  const treasuryPanels = [
    { value: 'treasury', label: 'حركة الخزينة والعهد', visible: treasuryPerms.can_view, content: <TreasuryTab /> },
    { value: 'category-summary', label: 'ملخص البنود', visible: true, content: <TreasuryCategorySummaryTab /> },
    { value: 'settings', label: 'إعدادات الحسابات', visible: treasuryPerms.can_view, content: <TreasurySettingsTab /> },
  ].filter(panel => panel.visible);

  if (error && !loading) {
    return <div className="space-y-4" dir="rtl"><QueryErrorRetry error={error} onRetry={() => { refetch(); }} title="تعذر تحميل البيانات المالية" /></div>;
  }

  return (
    <div className="space-y-5" dir="rtl">
      <PageHeader
        breadcrumbs={['الرئيسية', 'المصاريف والإيرادات']}
        breadcrumbLabel="مسار الصفحة"
        title="المصاريف والإيرادات"
        description={`${monthLabel} — ${balancePresentation.description}`}
        actions={<FinancePageActions monthLabel={monthLabel} isSyncing={isSyncing} carryingOver={carryingOver} expenseCount={expenseItems.length} syncSalaries={syncSalaries} handleCarryOver={handleCarryOver} />}
      />

      <Tabs defaultValue="monthly" className="w-full">
        <div className="w-full overflow-x-auto pb-2 scrollbar-hide">
          <TabsList className="bg-muted inline-flex min-w-max h-auto p-1">
            <TabsTrigger value="monthly">التحليلات الشهرية</TabsTrigger>
            {treasuryPanels.map(panel => <TabsTrigger key={panel.value} value={panel.value}>{panel.label}</TabsTrigger>)}
          </TabsList>
        </div>

        <TabsContent value="monthly" className="mt-4 space-y-5">
          {/* ── Summary ────────────────────────────────────── */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div data-summary-tone="success" className="summary-tone-card flex items-center gap-4 rounded-lg bg-card p-5 shadow-card">
          <div className="w-12 h-12 rounded-xl bg-emerald-100 dark:bg-emerald-950/40 flex items-center justify-center"><TrendingUp size={22} className="text-emerald-600" /></div>
          <div>
            <p className="text-[11px] text-muted-foreground">الإيرادات</p>
            <p className="text-2xl font-black text-foreground">{formatCurrency(revenue)}</p>
            <p className="text-[10px] text-muted-foreground">{revenueItems.length} عملية</p>
          </div>
        </div>
        <div data-summary-tone="destructive" className="summary-tone-card flex items-center gap-4 rounded-lg bg-card p-5 shadow-card">
          <div className="w-12 h-12 rounded-xl bg-rose-100 dark:bg-rose-950/40 flex items-center justify-center"><TrendingDown size={22} className="text-rose-500" /></div>
          <div>
            <p className="text-[11px] text-muted-foreground">المصاريف</p>
            <p className="text-2xl font-black text-foreground">{formatCurrency(expenses)}</p>
            <p className="text-[10px] text-muted-foreground">{expenseItems.length} عملية</p>
          </div>
        </div>
        <div data-summary-tone={balancePresentation.tone} className={`summary-tone-card flex items-center gap-4 rounded-lg bg-card p-5 shadow-card ring-2 ${balancePresentation.ring}`}>
          <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${balancePresentation.background}`}>
            <Wallet size={22} className={balancePresentation.icon} />
          </div>
          <div>
            <p className="text-[11px] text-muted-foreground">الرصيد الحالي</p>
            <p className="text-2xl font-black text-foreground">
              {balancePresentation.prefix}{formatCurrency(balance)}
            </p>
            <p className="text-[10px] font-semibold">{balancePresentation.label}</p>
          </div>
        </div>
      </div>

      {/* ── Two Columns ────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">

        {/* ── REVENUES ─────────────────────────────────── */}
        <div className="overflow-hidden rounded-lg border border-emerald-200/50 bg-card shadow-card dark:border-emerald-800/30">
          <div className="px-4 py-3 border-b border-border/50 bg-emerald-50/50 dark:bg-emerald-950/20 flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-emerald-700 dark:text-emerald-400"><Wallet size={14} aria-hidden /> الإيرادات</h3>
            <span className="text-xs text-emerald-600 font-bold">{formatCurrency(revenue)}</span>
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
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-rose-600 dark:text-rose-400"><TrendingDown size={14} aria-hidden /> المصاريف</h3>
            <span className="text-xs text-rose-500 font-bold">{formatCurrency(expenses)}</span>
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
      {hasRecommendationData(loading, revenue, expenses) && (
        <SmartRecommendations revenue={revenue} expenses={expenses} balance={balance} platformStats={platformStats} />
      )}
      </TabsContent>

        {treasuryPanels.map(panel => <TabsContent key={panel.value} value={panel.value}>{panel.content}</TabsContent>)}
      </Tabs>
      <FinanceDeleteConfirmation transaction={deleteTarget} isDeleting={isDeleting} onCancel={() => setDeleteTarget(null)} onConfirm={confirmDelete} />
    </div>
  );
}
