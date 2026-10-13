import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  Edit,
  FileText,
  Plus,
  Printer,
  RotateCcw,
  Trash2,
} from 'lucide-react';

import { advanceService } from '@services/advanceService';
import { getErrorMessage } from '@services/serviceError';
import { Button } from '@shared/components/ui/button';
import { DestructiveConfirmDialog } from '@shared/components/DestructiveConfirmDialog';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@shared/components/ui/dialog';
import { useToast } from '@shared/hooks/use-toast';
import { logError } from '@shared/lib/logger';
import type { TransactionsModalProps } from '@modules/advances/types/advance.types';
import { advanceTransactionRows } from '@modules/advances/lib/advanceTransactions';

import { AdvanceInlineEntry } from './AdvanceInlineEntry';
import { PrintSlip } from './AdvancePrintSlip';
import { AdvanceTransactionSummary } from './AdvanceTransactionSummary';
import { AdvanceTransactionsTable } from './AdvanceTransactionsTable';

export const TransactionsModal = ({ employeeId, employeeName, nationalId, totalDebt, totalPaid, remaining, advances, isWrittenOff, canEdit, onClose, onRefresh, onWriteOff, onRestore, onEditAdvance }: Readonly<TransactionsModalProps>) => {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const empAdvances = advances.filter(a => a.employee_id === employeeId);
  const allInstallments = advanceTransactionRows(empAdvances);

  const [showPrint, setShowPrint] = useState(false);
  const [showInlineAdd, setShowInlineAdd] = useState(false);
  const [deleteAdvanceId, setDeleteAdvanceId] = useState<string | null>(null);
  const [deletingAdvance, setDeletingAdvance] = useState(false);
  const [deleteInstallmentId, setDeleteInstallmentId] = useState<string | null>(null);
  const [deletingInstallment, setDeletingInstallment] = useState(false);

  const handleDeleteAdvance = async () => {
    if (!deleteAdvanceId) return;
    setDeletingAdvance(true);
    try {
      await advanceService.delete(deleteAdvanceId);
      toast({ title: t('advanceDeleted') });
      setDeleteAdvanceId(null);
      onRefresh();
    } catch (e) {
      logError('[Advances] delete advance failed', e);
      const message = getErrorMessage(e, t('advanceUnexpectedError'));
      toast({ title: t('errorDeleting'), description: message, variant: 'destructive' });
    } finally {
      setDeletingAdvance(false);
    }
  };

  const handleDeleteInstallment = async () => {
    if (!deleteInstallmentId) return;
    setDeletingInstallment(true);
    try {
      await advanceService.deleteInstallment(deleteInstallmentId);
      toast({ title: t('advanceRowDeleted') });
      setDeleteInstallmentId(null);
      onRefresh();
    } catch (e) {
      logError('[Advances] delete installment failed', e);
      const message = getErrorMessage(e, t('advanceUnexpectedError'));
      toast({ title: t('errorDeleting'), description: message, variant: 'destructive' });
    } finally {
      setDeletingInstallment(false);
    }
  };

  return (
    <>
      <Dialog open onOpenChange={v => !v && onClose()}>
        <DialogContent className="advances-dialog max-w-4xl max-h-[90vh] overflow-y-auto" dir={i18n.dir()}>
          <DialogHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <DialogTitle className="flex items-center gap-2">
                <FileText size={18} />
                {t('advanceHistoryTitle', { name: employeeName })}
              </DialogTitle>
              {/* Action buttons inside modal header */}
              {canEdit && !isWrittenOff && (
                <div className="flex flex-wrap items-center gap-2 me-8">
                  <Button size="sm" variant="default" className="h-7 text-xs gap-1.5" onClick={() => setShowInlineAdd(true)}>
                    <Plus size={12} /> {t('add')}
                  </Button>
                  {empAdvances.length > 0 && onEditAdvance && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs gap-1.5"
                      onClick={() => {
                        // Open the most recent active advance, not always the first one
                        const activeAdv = empAdvances.find(a => a.status === 'active') || empAdvances.at(-1);
                        if (!activeAdv) return;
                        onEditAdvance(activeAdv);
                      }}
                    >
                      <Edit size={12} /> {t('edit')}
                    </Button>
                  )}
                  {empAdvances.length > 0 && (
                    <Button
                      size="sm"
                      variant="destructive"
                      className="h-7 text-xs gap-1.5"
                      onClick={() => {
                        const activeAdv = empAdvances.find(a => a.status === 'active') || empAdvances.at(-1);
                        if (!activeAdv) return;
                        setDeleteAdvanceId(activeAdv.id);
                      }}
                    >
                      <Trash2 size={12} /> {t('advanceDelete')}
                    </Button>
                  )}
                  {remaining > 0 && onWriteOff && (
                    <Button size="sm" variant="destructive" className="h-7 text-xs gap-1.5" onClick={onWriteOff}>
                      <AlertTriangle size={12} /> {t('advanceWriteOffShort')}
                    </Button>
                  )}
                </div>
              )}
              {canEdit && isWrittenOff && onRestore && (
                <Button size="sm" variant="outline" className="h-7 text-xs gap-1.5 me-8 text-warning border-warning/40 hover:bg-warning/10" onClick={onRestore}>
                  <RotateCcw size={12} /> {t('advanceRestore')}
                </Button>
              )}
            </div>
          </DialogHeader>

          {/* Inline add form */}
          {showInlineAdd && (
            <div className="border border-border/60 rounded-xl p-4 bg-muted/20">
              <AdvanceInlineEntry
                employeeId={employeeId}
                onSaved={() => { setShowInlineAdd(false); onRefresh(); }}
                onCancel={() => setShowInlineAdd(false)}
              />
            </div>
          )}

          <AdvanceTransactionSummary totalDebt={totalDebt} totalPaid={totalPaid} remaining={remaining} />
          <AdvanceTransactionsTable
            rows={allInstallments}
            totalDebt={totalDebt}
            totalPaid={totalPaid}
            canEdit={canEdit}
            onRefresh={onRefresh}
            onRequestDelete={setDeleteInstallmentId}
          />
          <DialogFooter className="mt-2 gap-2">
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setShowPrint(true)}>
              <Printer size={14} /> {t('advancePrintStatement')}
            </Button>
            <Button variant="outline" onClick={onClose}>{t('close')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {showPrint && (
        <PrintSlip
          employeeName={employeeName}
          nationalId={nationalId}
          totalDebt={totalDebt}
          totalPaid={totalPaid}
          remaining={remaining}
          advances={advances.filter(a => a.employee_id === employeeId)}
          onClose={() => setShowPrint(false)}
        />
      )}

      <DestructiveConfirmDialog
        open={deleteAdvanceId !== null}
        title={t('advanceDeleteTitle')}
        description={t('advanceDeleteDescription')}
        confirmLabel={t('advanceDeletePermanently')}
        pending={deletingAdvance}
        onOpenChange={(open) => { if (!open) setDeleteAdvanceId(null); }}
        onConfirm={handleDeleteAdvance}
      />

      <DestructiveConfirmDialog
        open={deleteInstallmentId !== null}
        title={t('advanceDeleteRowTitle')}
        description={t('advanceDeleteRowDescription')}
        confirmLabel={t('advanceDeleteRowConfirm')}
        pending={deletingInstallment}
        onOpenChange={(open) => { if (!open) setDeleteInstallmentId(null); }}
        onConfirm={handleDeleteInstallment}
      />
    </>
  );
};
