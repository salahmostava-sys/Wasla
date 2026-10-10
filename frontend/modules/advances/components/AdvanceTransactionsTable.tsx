import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Paperclip, Trash2 } from 'lucide-react';

import { advanceService } from '@services/advanceService';
import { storageService } from '@services/storageService';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { TableScrollRegion } from '@shared/components/ui/table-scroll-region';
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
  const { t } = useTranslation();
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
      toast({ title: t('advanceNoteSaved') });
    } catch (error) {
      logError('[Advances] save note failed', error);
      toast({ title: t('error'), variant: 'destructive' });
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
      toast({ title: t('advanceAttachmentFailed'), variant: 'destructive' });
    }
  };

  if (rows.length === 0) {
    return <p className="py-8 text-center text-muted-foreground">{t('advanceNoTransactions')}</p>;
  }

  return (
    <TableScrollRegion ariaLabel={t('advanceTransactionsTable')} className="rounded-xl border border-border/50">
      <table className="data-table data-table-compact w-full text-sm">
        <thead>
          <tr className="ta-thead">
            <th className="ta-th w-10">#</th>
            <th className="ta-th">{t('month')}</th>
            <th className="ta-th">{t('advanceDate')}</th>
            <th className="ta-th">{t('advanceReceived')}</th>
            <th className="ta-th">{t('advanceRepaid')}</th>
            <th className="ta-th">{t('notes')}</th>
            <th className="ta-th w-16">{t('advanceAttachment')}</th>
            <th className="ta-th w-16">{t('delete')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={row.id} className="border-b border-border/30 transition-colors hover:bg-muted/20">
              <td className="ta-td text-muted-foreground">{index + 1}</td>
              <td className="ta-td" dir="ltr">{row.month_year}</td>
              <td className="ta-td text-muted-foreground">{row.advanceDate}</td>
              <td className="ta-td">
                <span className="font-mono text-xs font-semibold tabular-nums text-info">{formatCurrency(row.advanceTotal, t('currencySar'))}</span>
              </td>
              <td className="ta-td">
                {row.status === 'deducted'
                  ? <span className="font-mono text-xs font-semibold tabular-nums text-success">{formatCurrency(row.amount, t('currencySar'))}</span>
                  : <span className="text-xs text-muted-foreground/40">—</span>}
              </td>
              <td className="ta-td max-w-xs">
                {canEdit && editingNoteId === row.id ? (
                  <div className="flex items-center gap-2">
                    <Input
                      autoFocus
                      value={noteValue}
                      onChange={(event) => setNoteValue(event.target.value)}
                      className="h-7 text-xs"
                      aria-label={t('advanceNoteNamed', { row: index + 1, month: row.month_year })}
                      placeholder={t('advanceNotePlaceholder')}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') saveNote(row.id);
                        if (event.key === 'Escape') setEditingNoteId(null);
                      }}
                    />
                    <Button size="sm" className="h-7 px-2 text-xs" onClick={() => saveNote(row.id)} disabled={savingNote}>
                      {savingNote ? t('saving') : t('save')}
                    </Button>
                    <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => setEditingNoteId(null)}>
                      {t('cancel')}
                    </Button>
                  </div>
                ) : canEdit ? (
                  <Button
                    variant="ghost"
                    type="button"
                    className="w-full text-start text-xs text-muted-foreground transition-colors hover:text-foreground"
                    onClick={() => startEditingNote(row)}
                    title={t('advanceClickToEdit')}
                    aria-label={t('advanceEditNoteNamed', { row: index + 1, month: row.month_year })}
                  >
                    {row.notes || <span className="italic text-muted-foreground">{t('advanceClickToAdd')}</span>}
                  </Button>
                ) : <span className="text-xs text-muted-foreground">{row.notes || '—'}</span>}
              </td>
              <td className="ta-td">
                {row.attachmentUrl ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 text-muted-foreground hover:text-foreground"
                    onClick={() => openAttachment(row.attachmentUrl!)}
                    title={t('advanceViewAttachment')}
                    aria-label={t('advanceAttachmentNamed', { row: index + 1, month: row.month_year })}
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
                    title={t('advanceDeleteRow')}
                    aria-label={t('advanceDeleteRowNamed', { row: index + 1, month: row.month_year })}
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
            <td colSpan={3} className="ta-td font-bold text-muted-foreground">{t('total')}</td>
            <td className="ta-td font-mono font-bold tabular-nums text-info">{formatCurrency(totalDebt, t('currencySar'))}</td>
            <td className="ta-td font-mono font-bold tabular-nums text-success">{formatCurrency(totalPaid, t('currencySar'))}</td>
            <td colSpan={3} />
          </tr>
        </tfoot>
      </table>
    </TableScrollRegion>
  );
}
