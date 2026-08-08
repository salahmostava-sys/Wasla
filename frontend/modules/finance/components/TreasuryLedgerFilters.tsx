import { X } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import type { TreasuryAccount, TreasuryCategory, TreasuryTransaction, TreasuryTransactionType } from '../types/treasury';
import { TreasurySelect } from './TreasurySelect';

export type TreasuryLedgerFilterValues = {
  type: TreasuryTransactionType | '';
  accountId: string;
  categoryId: string;
  description: string;
};

export const EMPTY_TREASURY_LEDGER_FILTERS: TreasuryLedgerFilterValues = {
  type: '', accountId: '', categoryId: '', description: '',
};

export function TreasuryLedgerFilters({
  filters, accounts, categories, transactions, onChange, onClear,
}: Readonly<{
  filters: TreasuryLedgerFilterValues;
  accounts: readonly TreasuryAccount[];
  categories: readonly TreasuryCategory[];
  transactions: readonly TreasuryTransaction[];
  onChange: (filters: TreasuryLedgerFilterValues) => void;
  onClear: () => void;
}>) {
  const updateFilters = (updates: Partial<TreasuryLedgerFilterValues>) => onChange({ ...filters, ...updates });
  const activeCount = Object.values(filters).filter(Boolean).length;
  const totals = transactions.reduce((summary, transaction) => {
    if (transaction.type === 'income') summary.income += transaction.amount;
    else summary.expenses += transaction.amount;
    return summary;
  }, { income: 0, expenses: 0 });

  return (
    <div className="p-3 border-b border-border/50 bg-muted/10 flex flex-wrap gap-2 items-end">
      <div className="flex flex-col gap-1">
        <label htmlFor="filter-type" className="text-[10px] font-semibold text-muted-foreground">نوع العملية</label>
        <TreasurySelect id="filter-type" value={filters.type} onValueChange={type => updateFilters({ type: type as TreasuryTransactionType | '' })}
          placeholder="الكل" emptyLabel="الكل" className="h-7 min-w-[110px] text-xs" options={[
            { value: 'income', label: 'إيراد' }, { value: 'expense', label: 'مصروف' }, { value: 'transfer', label: 'تحويل' },
          ]} />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="filter-account" className="text-[10px] font-semibold text-muted-foreground">الحساب</label>
        <TreasurySelect id="filter-account" value={filters.accountId} onValueChange={accountId => updateFilters({ accountId })}
          placeholder="الكل" emptyLabel="الكل" className="h-7 min-w-[130px] text-xs"
          options={accounts.map(account => ({ value: account.id, label: account.name }))} />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="filter-category" className="text-[10px] font-semibold text-muted-foreground">البند</label>
        <TreasurySelect id="filter-category" value={filters.categoryId} onValueChange={categoryId => updateFilters({ categoryId })}
          placeholder="الكل" emptyLabel="الكل" className="h-7 min-w-[130px] text-xs"
          options={categories.map(category => ({ value: category.id, label: category.name }))} />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="filter-desc" className="text-[10px] font-semibold text-muted-foreground">البيان</label>
        <Input id="filter-desc" value={filters.description} onChange={event => updateFilters({ description: event.target.value })}
          placeholder="بحث في البيان..." className="h-7 text-xs w-36" />
      </div>
      {activeCount > 0 ? (
        <Button variant="ghost" size="sm" className="h-7 text-xs text-rose-500 hover:text-rose-600 hover:bg-rose-50 gap-1 mt-3.5 dark:hover:text-rose-300 dark:hover:bg-rose-950/40" onClick={onClear}>
          <X size={11} /> مسح الفلاتر
        </Button>
      ) : null}
      <div className="ms-auto mt-3.5 text-[11px] text-muted-foreground flex items-center gap-3">
        <span className="text-emerald-600 font-bold">إيرادات: {totals.income.toLocaleString('en-US')} ر.س</span>
        <span className="text-rose-500 font-bold">مصاريف: {totals.expenses.toLocaleString('en-US')} ر.س</span>
        <span className="text-muted-foreground">({transactions.length} قيد)</span>
      </div>
    </div>
  );
}
