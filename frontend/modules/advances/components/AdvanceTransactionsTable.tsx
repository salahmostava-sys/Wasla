import { useState } from 'react';
import { Paperclip, Trash2 } from 'lucide-react';

import { advanceService } from '@services/advanceService';
import { storageService } from '@services/storageService';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { useToast } from '@shared/hooks/use-toast';
import { formatCurrency } from '@shared/lib/formatters';
import { logError } from '@shared/lib/logger';
import type { AdvanceTransactionRow } from '@modules/advances/lib/advanceTransactions';

export function AdvanceTransactionsTable({
  rows,
  totalDebt,
  totalPaid,
  canEdit,
  onRefresh,
  onRequestDelete,
}: Readonly<{
  rows: AdvanceTransactionRow[];
  totalDebt: number;
  totalPaid: number;
  canEdit?: boolean;
  onRefresh: () => void;
  onRequestDelete: (installmentId: string) => void;
}>) {
  const { toast } = useToast();
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteValue, setNoteValue] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  const startEditingNote = (row: AdvanceTransactionRow) => {
    setEditingNoteId(row.id);
    setNoteValue(row.notes ?? '');
  };

  const saveNote = async (installmentId: string) => {
    setSavingNote(true);
    try {
      await advanceService.updateInstallmentNote(installmentId, noteValue || null);
      setEditingNoteId(null);
      onRefresh();
      toast({ title: 'تم حفظ الملاحظة' });
    } catch (error) {
      logError('[Advances] save note failed', error);
      toast({ title: 'خطأ', variant: 'destructive' });
    } finally {
      setSavingNote(false);
    }
  };

  const openAttachment = async (attachmentUrl: string) => {
    try {
      const signedUrl = await storageService.createSignedUrl('advance-attachments', attachmentUrl);
      window.open(signedUrl, '_blank');
    } catch (error) {
      logError('[Advances] open attachment failed', error);
      toast({ title: 'فشل فتح المرفق', variant: 'destructive' });
    }
  };

  if (rows.length === 0) {
    return <p className="py-8 text-center text-muted-foreground">لا توجد عمليات لهذا المندوب</p>;
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-border/50">
      <table className="data-table data-table-compact w-full text-sm">
        <thead>
          <tr className="ta-thead">
            <th className="ta-th w-10">#</th>
            <th className="ta-th">الشهر</th>
            <th className="ta-th">تاريخ السلفة</th>
            <th className="ta-th">أخذ كام</th>
            <th className="ta-th">سدّد كام</th>
            <th className="ta-th">ملاحظات</th>
            <th className="ta-th w-16">المرفق</th>
            <th className="ta-th w-16">حذف</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={row.id} className="border-b border-border/30 transition-colors hover:bg-muted/20">
              <td className="ta-td text-muted-foreground">{index + 1}</td>
              <td className="ta-td" dir="ltr">{row.month_year}</td>
              <td className="ta-td text-muted-foreground">{row.advanceDate}</td>
              <td className="ta-td">
                <span className="font-mono text-xs font-semibold tabular-nums text-info">{formatCurrency(row.advanceTotal)}</span>
              </td>
              <td className="ta-td">
                {row.status === 'deducted'
                  ? <span className="font-mono text-xs font-semibold tabular-nums text-success">{formatCurrency(row.amount)}</span>
                  : <span className="text-xs text-muted-foreground/40">—</span>}
              </td>
              <td className="ta-td max-w-xs">
                {editingNoteId === row.id ? (
                  <div className="flex items-center gap-2">
                    <Input
                      autoFocus
                      value={noteValue}
                      onChange={(event) => setNoteValue(event.target.value)}
                      className="h-7 text-xs"
                      placeholder="اكتب ملاحظة..."
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') saveNote(row.id);
                        if (event.key === 'Escape') setEditingNoteId(null);
                      }}
                    />
                    <Button size="sm" className="h-7 px-2 text-xs" onClick={() => saveNote(row.id)} disabled={savingNote}>
                      {savingNote ? '...' : 'حفظ'}
                    </Button>
                    <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => setEditingNoteId(null)}>
                      إلغاء
                    </Button>
                  </div>
                ) : (
                  <Button
                    variant="ghost"
                    type="button"
                    className="w-full text-start text-xs text-muted-foreground transition-colors hover:text-foreground"
                    onClick={() => startEditingNote(row)}
                    title="اضغط للتعديل"
                  >
                    {row.notes || <span className="italic text-muted-foreground/30">اضغط للإضافة</span>}
                  </Button>
                )}
              </td>
              <td className="ta-td">
                {row.attachmentUrl ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 text-muted-foreground hover:text-foreground"
                    onClick={() => openAttachment(row.attachmentUrl!)}
                    title="عرض المرفق"
                  >
                    <Paperclip size={14} />
                  </Button>
                ) : <span className="text-xs text-muted-foreground/30">—</span>}
              </td>
              <td className="ta-td">
                {canEdit ? (
                  <Button
                    variant="ghost"
                    type="button"
                    onClick={() => onRequestDelete(row.id)}
                    className="p-1 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                    title="حذف هذا الصف"
                  >
                    <Trash2 size={13} className="text-destructive" />
                  </Button>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-border/60 bg-muted/60">
            <td colSpan={3} className="ta-td font-bold text-muted-foreground">الإجمالي</td>
            <td className="ta-td font-mono font-bold tabular-nums text-info">{formatCurrency(totalDebt)}</td>
            <td className="ta-td font-mono font-bold tabular-nums text-success">{formatCurrency(totalPaid)}</td>
            <td colSpan={3} />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
