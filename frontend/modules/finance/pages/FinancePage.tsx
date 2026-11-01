import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { financeQueryKeys } from '@modules/finance/lib/queryKeys';
import { todayISO } from '@shared/lib/formatters';

import { useRef, useState } from 'react';
import { format } from 'date-fns';
import { ar, enUS } from 'date-fns/locale';
import { useTemporalContext } from '@app/providers/TemporalContext';
import { QueryErrorRetry } from '@shared/components/QueryErrorRetry';
import { useFinance } from '@modules/finance/hooks/useFinance';
import { financeService, type FinanceTransaction, type TransactionType } from '@services/financeService';
import { useToast } from '@shared/hooks/use-toast';
import { toast as sonnerToast } from '@shared/components/ui/sonner';
import { usePermissions } from '@shared/hooks/usePermissions';
import { useUrlTab } from '@shared/hooks/useUrlTab';
import { Tabs, TabsContent } from '@shared/components/ui/tabs';
import { PageHeader } from '@shared/components/layout/PageScaffold';
import { FinanceMonthlySummary, financeBalanceAppearance, FinanceDeleteConfirmation, FinancePageActions, FinanceSectionTabs, FinanceTreasuryPanels, FinanceRecommendations, FinanceTransactionSection } from '@modules/finance/components/FinancePageSections';

type FinanceTab = 'monthly' | 'treasury' | 'category-summary' | 'settings';
const isFinanceTab = (value: string | null): value is FinanceTab =>
  value === 'monthly' || value === 'treasury' || value === 'category-summary' || value === 'settings';

/** Treasury and its settings need the treasury permission; a link to either opens on Monthly instead. */
const visibleFinanceTab = (tab: FinanceTab, canViewTreasury: boolean): FinanceTab =>
  canViewTreasury || (tab !== 'treasury' && tab !== 'settings') ? tab : 'monthly';

export default function FinancePage() {
  const { tab, onTabChange } = useUrlTab(isFinanceTab, 'monthly', { replace: false });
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
    const today = todayISO();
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
        description={tr(financeBalanceAppearance(balance).resultKey)}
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

      <Tabs value={visibleFinanceTab(tab, treasuryPerms.can_view)} onValueChange={onTabChange} className="w-full">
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
