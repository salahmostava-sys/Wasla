import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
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
  const { t } = useTranslation();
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
        <label id="filter-type-label" htmlFor="filter-type" className="text-xs font-semibold text-muted-foreground">{t('treasuryFilterTransactionType')}</label>
        <TreasurySelect id="filter-type" ariaLabel={t('treasuryFilterTransactionType')} value={filters.type} onValueChange={type => updateFilters({ type: type as TreasuryTransactionType | '' })}
          placeholder={t('all')} emptyLabel={t('all')} className="h-7 min-w-[110px] text-xs" options={[
            { value: 'income', label: t('treasuryTypeIncome') },
            { value: 'expense', label: t('treasuryTypeExpense') },
            { value: 'transfer', label: t('treasuryTypeTransfer') },
          ]} />
      </div>
      <div className="flex flex-col gap-1">
        <label id="filter-account-label" htmlFor="filter-account" className="text-xs font-semibold text-muted-foreground">{t('treasuryColAccount')}</label>
        <TreasurySelect id="filter-account" ariaLabel={t('treasuryColAccount')} value={filters.accountId} onValueChange={accountId => updateFilters({ accountId })}
          placeholder={t('all')} emptyLabel={t('all')} className="h-7 min-w-[130px] text-xs"
          options={accounts.map(account => ({ value: account.id, label: account.name }))} />
      </div>
      <div className="flex flex-col gap-1">
        <label id="filter-category-label" htmlFor="filter-category" className="text-xs font-semibold text-muted-foreground">{t('treasuryColCategory')}</label>
        <TreasurySelect id="filter-category" ariaLabel={t('treasuryColCategory')} value={filters.categoryId} onValueChange={categoryId => updateFilters({ categoryId })}
          placeholder={t('all')} emptyLabel={t('all')} className="h-7 min-w-[130px] text-xs"
          options={categories.map(category => ({ value: category.id, label: category.name }))} />
      </div>
      <div className="flex flex-col gap-1">
        <label id="filter-desc-label" htmlFor="filter-desc" className="text-xs font-semibold text-muted-foreground">{t('treasuryColDescription')}</label>
        <Input id="filter-desc" type="search" aria-label={t('treasuryColDescription')} value={filters.description} onChange={event => updateFilters({ description: event.target.value })}
          placeholder={t('treasurySearchDescription')} className="h-7 text-xs w-36" />
      </div>
      {activeCount > 0 ? (
        <Button variant="ghost" size="sm" className="h-7 text-xs text-destructive hover:bg-destructive/10 gap-1 mt-3.5" onClick={onClear}>
          <X size={11} aria-hidden /> {t('treasuryClearFilters')}
        </Button>
      ) : null}
      {/* `output` so the running totals are announced as they change with the filters. */}
      <output className="ms-auto mt-3.5 text-xs text-muted-foreground flex flex-wrap items-center gap-3">
        <span className="text-success font-bold">{t('treasuryTotalsIncomeInline', { amount: totals.income.toLocaleString('en-US') })}</span>
        <span className="text-destructive font-bold">{t('treasuryTotalsExpensesInline', { amount: totals.expenses.toLocaleString('en-US') })}</span>
        <span className="text-muted-foreground">({t('treasuryEntriesCount', { count: transactions.length })})</span>
      </output>
    </div>
  );
}
