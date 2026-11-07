import { useTranslation } from 'react-i18next';
import { formatCurrency } from '@shared/lib/formatters';
import type React from 'react';
import { type Dispatch, type SetStateAction } from 'react';
import { Plus, Trash2, RefreshCw, Lock } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { focusInlineEditor } from '@shared/lib/focusInlineEditor';
import { Input } from '@shared/components/ui/input';
import { type FinanceTransaction, type TransactionType } from '@services/financeService';

// ── Shared Table Components ────────────────────────────────────────

export type FinanceNewRowForm = { amount: string; description: string };

export type TableProps = {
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

export type TransactionTableProps = TableProps & { type: 'revenue' | 'expense' };

export function TransactionTable(props: Readonly<TransactionTableProps>) {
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
          <th className="table-col-compact ta-th text-center text-xs whitespace-nowrap">{tr('pageUiAmountSar')}</th>
          <th className="ta-th text-start text-xs">{tr('pageUiDescription')}</th>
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
      <table className="data-table w-full text-sm">
        {renderFinanceTableHeader()}
        <tbody>
          {renderStoredTransactions()}
          {renderNewTransactionRow()}
        </tbody>
      </table>
    </div>
  );
}

export function transactionTableAppearance(type: TransactionType) {
  if (type === 'revenue')
    return {
      colorBg: 'bg-success hover:bg-success',
      rowBorder:
        'border-success/30 bg-success/5',
      emptyLabel: 'pageUiEmptyRevenue',
      descriptionLabel: 'pageUiRevenueDescription',
    };
  return {
    colorBg: 'bg-destructive hover:bg-destructive',
    rowBorder: 'border-destructive/30 bg-destructive/5',
    emptyLabel: 'pageUiEmptyExpenses',
    descriptionLabel: 'pageUiExpenseDescription',
  };
}

export function FinanceTransactionRow(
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
  const colorText = isRev ? 'text-success' : 'text-destructive';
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
