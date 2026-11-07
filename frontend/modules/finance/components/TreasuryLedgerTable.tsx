import type { ReactNode } from 'react';
import { ArrowLeftRight, Download, Edit, Paperclip, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@shared/components/ui/button';
import { TableStatusPanel } from '@shared/components/ui/table-status-panel';
import type { TreasuryTransaction, TreasuryTransactionType } from '../types/treasury';

const TYPE_LABEL_KEYS: Record<TreasuryTransactionType, string> = {
  income: 'treasuryTypeIncome',
  expense: 'treasuryTypeExpense',
  transfer: 'treasuryTypeTransfer',
};

/**
 * Semantic tokens rather than the raw emerald/rose/blue palette: the same three
 * meanings already exist as success/destructive/info, and the palette classes only
 * carried a dark variant for the text, not for every surface they were paired with.
 */
const TYPE_STYLES: Record<TreasuryTransactionType, string> = {
  income: 'bg-success/10 text-success',
  expense: 'bg-destructive/10 text-destructive',
  transfer: 'bg-info/10 text-info',
};

const AMOUNT_PLACEHOLDER = '—';

function TreasuryLedgerRow({
  transaction, index, onEdit, onDelete, onViewAttachment, onDownloadAttachment,
}: Readonly<{
  transaction: TreasuryTransaction;
  index: number;
  onEdit: (transaction: TreasuryTransaction) => void;
  onDelete: (transaction: TreasuryTransaction) => void;
  onViewAttachment: (transaction: TreasuryTransaction) => void;
  onDownloadAttachment: (transaction: TreasuryTransaction) => void;
}>) {
  const { t } = useTranslation();
  const typeLabel = t(TYPE_LABEL_KEYS[transaction.type]);
  const amount = transaction.amount.toLocaleString('en-US');

  return (
    <tr className="border-b border-border/30 hover:bg-muted/20">
      <td className="ta-td text-muted-foreground text-xs">{index + 1}</td>
      <td className="ta-td text-xs"><span dir="ltr">{transaction.transaction_date}</span></td>
      <th scope="row" className="ta-td max-w-xs truncate font-normal" title={transaction.description || ''}>
        {transaction.description || AMOUNT_PLACEHOLDER}
      </th>
      <td className="ta-td font-medium text-xs">
        {transaction.type === 'transfer' ? (
          <div
            className="flex items-center gap-1"
            title={t('treasuryTransferBetween', {
              from: transaction.account?.name ?? '',
              to: transaction.transfer_to_account?.name ?? '',
            })}
          >
            <span className="text-destructive truncate max-w-[60px]">{transaction.account?.name}</span>
            <ArrowLeftRight size={10} className="text-muted-foreground flex-shrink-0" aria-hidden />
            <span className="text-success truncate max-w-[60px]">{transaction.transfer_to_account?.name}</span>
          </div>
        ) : transaction.account?.name}
      </td>
      <td className="ta-td">
        <span className={`text-xs font-semibold px-1.5 py-0.5 rounded-sm ${TYPE_STYLES[transaction.type]}`}>
          {typeLabel}
        </span>
      </td>
      <td className="ta-td text-xs">
        <div>{transaction.category?.name || AMOUNT_PLACEHOLDER}</div>
        {transaction.app?.name ? <div className="text-xs text-muted-foreground font-semibold bg-muted px-1.5 py-0.5 rounded-sm inline-block mt-0.5">{transaction.app.name}</div> : null}
      </td>
      <td className="ta-td text-success font-bold">{transaction.type === 'income' ? amount : AMOUNT_PLACEHOLDER}</td>
      <td className="ta-td text-destructive font-bold">{transaction.type !== 'income' ? amount : AMOUNT_PLACEHOLDER}</td>
      <td className="ta-td text-center">
        {transaction.attachment_url ? (
          <div className="flex items-center justify-center gap-0.5">
            <Button variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground hover:text-foreground" title={t('treasuryViewAttachment')} aria-label={t('treasuryViewAttachment')} onClick={() => onViewAttachment(transaction)}><Paperclip size={13} aria-hidden /></Button>
            <Button variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground hover:text-foreground" title={t('treasuryDownloadAttachment')} aria-label={t('treasuryDownloadAttachment')} onClick={() => onDownloadAttachment(transaction)}><Download size={13} aria-hidden /></Button>
          </div>
        ) : AMOUNT_PLACEHOLDER}
      </td>
      <td className="ta-td text-center">
        <div className="flex items-center gap-0.5 justify-center">
          {/*
            These carried only `title`, so the accessible name depended on the tooltip.
            Both now name themselves, and the delete label says what it will remove.
          */}
          <Button variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground hover:text-primary hover:bg-primary/10" title={t('treasuryEditEntry')} aria-label={t('treasuryEditEntry')} onClick={() => onEdit(transaction)}><Edit size={12} aria-hidden /></Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
            title={t('treasuryDeleteEntry', { type: typeLabel, amount })}
            aria-label={t('treasuryDeleteEntry', { type: typeLabel, amount })}
            onClick={() => onDelete(transaction)}
          >
            <Trash2 size={12} className="text-destructive" aria-hidden />
          </Button>
        </div>
      </td>
    </tr>
  );
}

export function TreasuryLedgerTable({
  transactions, editingTransactionId, editRow, onEdit, onDelete, onViewAttachment, onDownloadAttachment,
}: Readonly<{
  transactions: readonly TreasuryTransaction[];
  editingTransactionId: string | null;
  editRow: ReactNode;
  onEdit: (transaction: TreasuryTransaction) => void;
  onDelete: (transaction: TreasuryTransaction) => void;
  onViewAttachment: (transaction: TreasuryTransaction) => void;
  onDownloadAttachment: (transaction: TreasuryTransaction) => void;
}>) {
  const { t } = useTranslation();

  const columns = [
    { key: 'sequence', label: t('sequence'), className: 'w-10' },
    { key: 'date', label: t('date'), className: 'w-px whitespace-nowrap' },
    { key: 'description', label: t('treasuryColDescription'), className: '' },
    { key: 'account', label: t('treasuryColAccount'), className: 'whitespace-nowrap' },
    { key: 'type', label: t('treasuryColType'), className: 'w-px whitespace-nowrap' },
    { key: 'category', label: t('treasuryColCategory'), className: 'whitespace-nowrap' },
    { key: 'debit', label: t('treasuryColDebit'), className: 'w-px whitespace-nowrap' },
    { key: 'credit', label: t('treasuryColCredit'), className: 'w-px whitespace-nowrap' },
    { key: 'attachment', label: t('treasuryColAttachment'), className: 'w-12 text-center' },
    { key: 'actions', label: t('actions'), className: 'w-20 text-center' },
  ];

  return (
    <div className="overflow-x-auto">
      <table className="data-table w-full text-sm" aria-label={t('treasuryLedgerLabel')}>
        <thead className="bg-muted/40 text-xs"><tr>
          {columns.map((column) => (
            <th key={column.key} scope="col" className={`ta-th ${column.className}`}>{column.label}</th>
          ))}
        </tr></thead>
        <tbody>
          {transactions.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="p-0">
                <TableStatusPanel
                  status="empty"
                  title={t('treasuryNoTransactions')}
                  description={t('treasuryNoTransactionsHint')}
                />
              </td>
            </tr>
          ) : transactions.map((transaction, index) => (
            editingTransactionId === transaction.id ? editRow : <TreasuryLedgerRow key={transaction.id} transaction={transaction} index={index} onEdit={onEdit} onDelete={onDelete} onViewAttachment={onViewAttachment} onDownloadAttachment={onDownloadAttachment} />
          ))}
        </tbody>
      </table>
    </div>
  );
}
