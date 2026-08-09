import { useState } from 'react';
import {
  AlertTriangle,
  Edit,
  FileText,
  Paperclip,
  Plus,
  Printer,
  RotateCcw,
  Trash2,
} from 'lucide-react';

import { advanceService } from '@services/advanceService';
import { getErrorMessage } from '@services/serviceError';
import { storageService } from '@services/storageService';
import { Button } from '@shared/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@shared/components/ui/dialog';
import { Input } from '@shared/components/ui/input';
import { useToast } from '@shared/hooks/use-toast';
import { formatCurrency } from '@shared/lib/formatters';
import { logError } from '@shared/lib/logger';
import type {
  Installment,
  TransactionsModalProps,
} from '@modules/advances/types/advance.types';
import { advanceTransactionRows } from '@modules/advances/lib/advanceTransactions';

import { InlineRowEntry } from './AddAdvanceModal';
import { PrintSlip } from './AdvancePrintSlip';

export const TransactionsModal = ({ employeeId, employeeName, nationalId, totalDebt, totalPaid, remaining, advances, isWrittenOff, canEdit, onClose, onRefresh, onWriteOff, onRestore, onEditAdvance }: Readonly<TransactionsModalProps>) => {
  const { toast } = useToast();
  const empAdvances = advances.filter(a => a.employee_id === employeeId);
  const allInstallments = advanceTransactionRows(empAdvances);

  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteValue, setNoteValue] = useState('');
  const [savingNote, setSavingNote] = useState(false);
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
      toast({ title: 'تم حذف السلفة نهائياً' });
      setDeleteAdvanceId(null);
      onRefresh();
    } catch (e) {
      logError('[Advances] delete advance failed', e);
      const message = getErrorMessage(e, 'حدث خطأ غير متوقع');
      toast({ title: 'خطأ في الحذف', description: message, variant: 'destructive' });
    } finally {
      setDeletingAdvance(false);
    }
  };

  const handleDeleteInstallment = async () => {
    if (!deleteInstallmentId) return;
    setDeletingInstallment(true);
    try {
      await advanceService.deleteInstallment(deleteInstallmentId);
      toast({ title: 'تم حذف الصف' });
      setDeleteInstallmentId(null);
      onRefresh();
    } catch (e) {
      logError('[Advances] delete installment failed', e);
      const message = getErrorMessage(e, 'حدث خطأ غير متوقع');
      toast({ title: 'خطأ في الحذف', description: message, variant: 'destructive' });
    } finally {
      setDeletingInstallment(false);
    }
  };

  const startEditNote = (inst: Installment) => { setEditingNoteId(inst.id); setNoteValue(inst.notes ?? ''); };
  const saveNote = async (instId: string) => {
    setSavingNote(true);
    try {
      await advanceService.updateInstallmentNote(instId, noteValue || null);
      setEditingNoteId(null);
      onRefresh();
      toast({ title: 'تم حفظ الملاحظة' });
    } catch {
      logError('[Advances] save note failed', new Error('Save note failed'));
      toast({ title: 'خطأ', variant: 'destructive' });
    } finally {
      setSavingNote(false);
    }
  };

  return (
    <>
      <Dialog open onOpenChange={v => !v && onClose()}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto" dir="rtl">
          <DialogHeader>
            <div className="flex items-center justify-between gap-3">
              <DialogTitle className="flex items-center gap-2">
                <FileText size={18} />
                سجل العمليات — {employeeName}
              </DialogTitle>
              {/* Action buttons inside modal header */}
              {canEdit && !isWrittenOff && (
                <div className="flex items-center gap-2 me-8">
                  <Button size="sm" variant="default" className="h-7 text-xs gap-1.5" onClick={() => setShowInlineAdd(true)}>
                    <Plus size={12} /> إضافة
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
                      <Edit size={12} /> تعديل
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
                      <Trash2 size={12} className="text-destructive" /> حذف السلفة
                    </Button>
                  )}
                  {remaining > 0 && onWriteOff && (
                    <Button size="sm" variant="destructive" className="h-7 text-xs gap-1.5" onClick={onWriteOff}>
                      <AlertTriangle size={12} /> إعدام
                    </Button>
                  )}
                </div>
              )}
              {canEdit && isWrittenOff && onRestore && (
                <Button size="sm" variant="outline" className="h-7 text-xs gap-1.5 me-8 text-warning border-warning/40 hover:bg-warning/10" onClick={onRestore}>
                  <RotateCcw size={12} /> استرداد الديون
                </Button>
              )}
            </div>
          </DialogHeader>

          {/* Inline add form */}
          {showInlineAdd && (
            <div className="border border-border/60 rounded-xl p-4 bg-muted/20">
              <InlineRowEntry
                employeeId={employeeId}
                onSaved={() => { setShowInlineAdd(false); onRefresh(); }}
                onCancel={() => setShowInlineAdd(false)}
              />
            </div>
          )}

          <div className="grid grid-cols-3 gap-3 mb-2">
            <div className="bg-info/10 rounded-xl p-3 text-center">
              <p className="text-xs text-muted-foreground">إجمالي المديونية</p>
              <p className="text-lg font-bold text-info">{formatCurrency(totalDebt)}</p>
            </div>
            <div className="bg-success/10 rounded-xl p-3 text-center">
              <p className="text-xs text-muted-foreground">إجمالي المسدّد</p>
              <p className="text-lg font-bold text-success">{formatCurrency(totalPaid)}</p>
            </div>
            <div className="bg-destructive/10 rounded-xl p-3 text-center">
              <p className="text-xs text-muted-foreground">المتبقي</p>
              <p className="text-lg font-bold text-destructive">{formatCurrency(remaining)}</p>
            </div>
          </div>
          {allInstallments.length === 0 ? (
            <p className="text-center text-muted-foreground py-8">لا توجد عمليات لهذا المندوب</p>
          ) : (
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
                  {allInstallments.map((inst, idx) => (
                    <tr key={inst.id} className="border-b border-border/30 hover:bg-muted/20 transition-colors">
                      <td className="ta-td text-muted-foreground">{idx + 1}</td>
                      <td className="ta-td" dir="ltr">{inst.month_year}</td>
                      <td className="ta-td text-muted-foreground">{inst.advanceDate}</td>
                      <td className="ta-td">
                        <span className="font-semibold text-info text-xs">{formatCurrency(inst.advanceTotal)}</span>
                      </td>
                      <td className="ta-td">
                        {inst.status === 'deducted'
                          ? <span className="font-semibold text-success text-xs">{formatCurrency(inst.amount)}</span>
                          : <span className="text-muted-foreground/40 text-xs">—</span>}
                      </td>
                      <td className="ta-td max-w-xs">
                        {editingNoteId === inst.id ? (
                          <div className="flex items-center gap-2">
                            <Input autoFocus value={noteValue} onChange={e => setNoteValue(e.target.value)} className="h-7 text-xs"
                              placeholder="اكتب ملاحظة..."
                              onKeyDown={e => {
                                if (e.key === 'Enter') {
                                  saveNote(inst.id);
                                  return;
                                }
                                if (e.key === 'Escape') setEditingNoteId(null);
                              }} />
                            <Button size="sm" className="h-7 text-xs px-2" onClick={() => saveNote(inst.id)} disabled={savingNote}>{savingNote ? '...' : 'حفظ'}</Button>
                            <Button size="sm" variant="outline" className="h-7 text-xs px-2" onClick={() => setEditingNoteId(null)}>إلغاء</Button>
                          </div>
                        ) : (
                          <Button variant="ghost"
                            type="button"
                            className="text-xs text-muted-foreground hover:text-foreground transition-colors text-start w-full"
                            onClick={() => startEditNote(inst)}
                            title="اضغط للتعديل"
                          >
                            {inst.notes || <span className="text-muted-foreground/30 italic">اضغط للإضافة</span>}
                          </Button>
                        )}
                      </td>
                      <td className="ta-td">
                        {inst.attachmentUrl ? (
                          <Button variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground hover:text-foreground" onClick={async (e) => {
                            e.stopPropagation();
                            try {
                              const url = await storageService.createSignedUrl('advance-attachments', inst.attachmentUrl!);
                              window.open(url, '_blank');
                            } catch {
                              toast({ title: 'فشل فتح المرفق', variant: 'destructive' });
                            }
                          }} title="عرض المرفق">
                            <Paperclip size={14} />
                          </Button>
                        ) : (
                          <span className="text-muted-foreground/30 text-xs">—</span>
                        )}
                      </td>
                      <td className="ta-td">
                        {canEdit && (
                          <Button variant="ghost" type="button"
                            onClick={(e) => { e.stopPropagation(); setDeleteInstallmentId(inst.id); }}
                            className="p-1 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors"
                            title="حذف هذا الصف"
                          >
                            <Trash2 size={13} className="text-destructive" />
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-muted/60 border-t-2 border-border/60">
                    <td colSpan={3} className="ta-td font-bold text-muted-foreground">الإجمالي</td>
                    <td className="ta-td font-bold text-info">{formatCurrency(totalDebt)}</td>
                    <td className="ta-td font-bold text-success">{formatCurrency(totalPaid)}</td>
                    <td colSpan={3} />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
          <DialogFooter className="mt-2 gap-2">
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setShowPrint(true)}>
              <Printer size={14} /> طباعة الكشف
            </Button>
            <Button variant="outline" onClick={onClose}>إغلاق</Button>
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

      {/* ── Confirm Delete Advance Dialog ── */}
      {deleteAdvanceId && (
        <Dialog open onOpenChange={v => !v && setDeleteAdvanceId(null)}>
          <DialogContent className="max-w-sm" dir="rtl">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-destructive">
                <AlertTriangle size={18} /> تأكيد حذف السلفة
              </DialogTitle>
            </DialogHeader>
            <p className="text-sm text-muted-foreground">
              سيتم حذف هذه السلفة وجميع أقساطها نهائياً ولا يمكن التراجع عن هذا الإجراء.
            </p>
            <DialogFooter className="gap-2 mt-2">
              <Button variant="outline" onClick={() => setDeleteAdvanceId(null)}>إلغاء</Button>
              <Button variant="destructive" onClick={handleDeleteAdvance} disabled={deletingAdvance}>
                {deletingAdvance ? '...' : 'حذف نهائياً'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* ── Confirm Delete Single Installment Row ── */}
      {deleteInstallmentId && (
        <Dialog open onOpenChange={v => !v && setDeleteInstallmentId(null)}>
          <DialogContent className="max-w-sm" dir="rtl">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-destructive">
                <AlertTriangle size={18} /> حذف صف من السجل
              </DialogTitle>
            </DialogHeader>
            <p className="text-sm text-muted-foreground">
              سيتم حذف هذا الصف من سجل العمليات نهائياً. هل تريد المتابعة؟
            </p>
            <DialogFooter className="gap-2 mt-2">
              <Button variant="outline" onClick={() => setDeleteInstallmentId(null)}>إلغاء</Button>
              <Button variant="destructive" onClick={handleDeleteInstallment} disabled={deletingInstallment}>
                {deletingInstallment ? '...' : 'حذف الصف'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
};
