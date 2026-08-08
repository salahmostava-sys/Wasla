import type { ReactNode } from 'react';
import { ArrowLeftRight, Download, Edit, Paperclip, Trash2 } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import type { TreasuryTransaction, TreasuryTransactionType } from '../types/treasury';

function transactionTypeLabel(type: TreasuryTransactionType): string {
  if (type === 'income') return 'إيراد';
  if (type === 'expense') return 'مصروف';
  return 'تحويل';
}

function transactionTypeStyle(type: TreasuryTransactionType): string {
  if (type === 'income') return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400';
  if (type === 'expense') return 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400';
  return 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400';
}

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
  return (
    <tr className="border-b border-border/30 hover:bg-muted/20">
      <td className="ta-td text-muted-foreground text-xs">{index + 1}</td>
      <td className="ta-td text-xs" dir="ltr">{transaction.transaction_date}</td>
      <td className="ta-td max-w-xs truncate" title={transaction.description || ''}>{transaction.description || '—'}</td>
      <td className="ta-td font-medium text-xs">
        {transaction.type === 'transfer' ? (
          <div className="flex items-center gap-1">
            <span className="text-rose-500 truncate max-w-[60px]">{transaction.account?.name}</span>
            <ArrowLeftRight size={10} className="text-muted-foreground flex-shrink-0" />
            <span className="text-emerald-600 truncate max-w-[60px]">{transaction.transfer_to_account?.name}</span>
          </div>
        ) : transaction.account?.name}
      </td>
      <td className="ta-td">
        <span className={`text-[11px] font-semibold px-1.5 py-0.5 rounded-sm ${transactionTypeStyle(transaction.type)}`}>
          {transactionTypeLabel(transaction.type)}
        </span>
      </td>
      <td className="ta-td text-xs">
        <div>{transaction.category?.name || '—'}</div>
        {transaction.app?.name ? <div className="text-[10px] text-muted-foreground font-semibold bg-muted px-1.5 py-0.5 rounded-sm inline-block mt-0.5">{transaction.app.name}</div> : null}
      </td>
      <td className="ta-td text-emerald-600 font-bold">{transaction.type === 'income' ? transaction.amount.toLocaleString('en-US') : '—'}</td>
      <td className="ta-td text-rose-500 font-bold">{transaction.type !== 'income' ? transaction.amount.toLocaleString('en-US') : '—'}</td>
      <td className="ta-td">
        {transaction.attachment_url ? (
          <div className="flex items-center justify-center gap-0.5">
            <Button variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground hover:text-foreground" aria-label="عرض المرفق" onClick={() => onViewAttachment(transaction)}><Paperclip size={13} /></Button>
            <Button variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground hover:text-foreground" aria-label="تحميل المرفق" onClick={() => onDownloadAttachment(transaction)}><Download size={13} /></Button>
          </div>
        ) : '—'}
      </td>
      <td className="ta-td">
        <div className="flex items-center gap-0.5 justify-center">
          <Button variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground hover:text-primary hover:bg-primary/10" title="تعديل القيد" onClick={() => onEdit(transaction)}><Edit size={12} /></Button>
          <Button variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground hover:text-destructive hover:bg-destructive/10" title={`حذف — ${transactionTypeLabel(transaction.type)} ${transaction.amount.toLocaleString('en-US')} ر.س`} onClick={() => onDelete(transaction)}><Trash2 size={12} className="text-destructive" /></Button>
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
  return (
    <div className="overflow-x-auto">
      <table className="data-table w-full text-sm">
        <thead className="bg-muted/40 text-xs"><tr>
          <th className="ta-th w-10">م</th><th className="ta-th w-28">التاريخ</th><th className="ta-th">البيان</th>
          <th className="ta-th w-36">الحساب</th><th className="ta-th w-24">النوع</th><th className="ta-th w-36">البند</th>
          <th className="ta-th w-28">مدين (إيراد)</th><th className="ta-th w-28">دائن (مصروف)</th><th className="ta-th w-12">مرفق</th><th className="ta-th w-20">إجراءات</th>
        </tr></thead>
        <tbody>
          {transactions.length === 0 ? <tr><td colSpan={10} className="ta-td text-center text-muted-foreground py-8">لا توجد حركات في هذه الفترة</td></tr> : transactions.map((transaction, index) => (
            editingTransactionId === transaction.id ? editRow : <TreasuryLedgerRow key={transaction.id} transaction={transaction} index={index} onEdit={onEdit} onDelete={onDelete} onViewAttachment={onViewAttachment} onDownloadAttachment={onDownloadAttachment} />
          ))}
        </tbody>
      </table>
    </div>
  );
}
