import { useState } from 'react';
import { Edit, ExternalLink } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@shared/components/ui/dialog';
import { Input } from '@shared/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { ResizableTextarea } from '@shared/components/ui/resizable-textarea';
import { useToast } from '@shared/hooks/use-toast';
import { logError } from '@shared/lib/logger';
import { advanceService, type AdvancePayload } from '@services/advanceService';
import { getErrorMessage } from '@services/serviceError';
import { storageService } from '@services/storageService';
import { buildInstallmentsPayload, type AdvanceStatus, type EditAdvanceModalProps } from '../types/advance.types';

export function EditAdvanceModal({ advance, onClose, onSaved }: Readonly<EditAdvanceModalProps>) {
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    amount: advance.amount.toString(),
    disbursement_date: advance.disbursement_date,
    first_deduction_month: advance.first_deduction_month,
    status: advance.status,
    note: advance.note ?? '',
  });
  const [file, setFile] = useState<File | null>(null);

  const amount = Number.parseFloat(form.amount) || 0;
  const monthlyAmount = advance.monthly_amount > 0 ? advance.monthly_amount : 1;
  const projectedInstallments = Math.ceil(amount / monthlyAmount);

  const handleSave = async () => {
    setSaving(true);
    try {
      let attachmentUrl = advance.attachment_url;
      if (file) {
        const extension = file.name.split('.').pop();
        attachmentUrl = await storageService.uploadFile('advance-attachments', `${advance.employee_id}-${Date.now()}.${extension}`, file);
      }

      const payload: Partial<AdvancePayload> = {
        amount,
        disbursement_date: form.disbursement_date,
        monthly_amount: monthlyAmount,
        total_installments: projectedInstallments,
        first_deduction_month: form.first_deduction_month,
        status: form.status,
        note: form.note || null,
        attachment_url: attachmentUrl,
      };
      await advanceService.update(advance.id, payload);
      await advanceService.deletePendingInstallments(advance.id);

      const paidInstallments = (advance.advance_installments || []).filter((installment) => installment.status === 'deducted');
      const paidAmount = paidInstallments.reduce((sum, installment) => sum + installment.amount, 0);
      const remainingCount = Math.max(projectedInstallments - paidInstallments.length, 0);
      const remainingAmount = Math.max(amount - paidAmount, 0);
      const installments = buildInstallmentsPayload(advance.id, form.first_deduction_month, remainingAmount, remainingCount);
      if (installments.length > 0) await advanceService.createInstallments(installments);

      toast({ title: 'تم تحديث السلفة' });
      onSaved();
      onClose();
    } catch (error) {
      logError('[Advances] save installments failed', error);
      toast({ title: 'حدث خطأ', description: getErrorMessage(error, 'حدث خطأ غير متوقع'), variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const openAttachment = async () => {
    if (!advance.attachment_url) return;
    try {
      const url = await storageService.createSignedUrl('advance-attachments', advance.attachment_url);
      window.open(url, '_blank');
    } catch {
      toast({ title: 'فشل فتح المرفق', variant: 'destructive' });
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg" dir="rtl">
        <DialogHeader><DialogTitle className="flex items-center gap-1.5"><Edit size={15} aria-hidden /> تعديل السلفة — {advance.employees?.name}</DialogTitle></DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2">
            <label htmlFor="edit-advance-amount" className="mb-1 block text-sm font-medium">المبلغ الإجمالي (ر.س)</label>
            <Input id="edit-advance-amount" type="number" value={form.amount} onChange={(event) => setForm((current) => ({ ...current, amount: event.target.value }))} />
          </div>
          <div>
            <label htmlFor="edit-advance-date" className="mb-1 block text-sm font-medium">تاريخ الصرف</label>
            <Input id="edit-advance-date" type="date" value={form.disbursement_date} onChange={(event) => setForm((current) => ({ ...current, disbursement_date: event.target.value }))} />
          </div>
          <div>
            <label htmlFor="edit-advance-first-month" className="mb-1 block text-sm font-medium">أول شهر خصم</label>
            <Input id="edit-advance-first-month" type="month" value={form.first_deduction_month} onChange={(event) => setForm((current) => ({ ...current, first_deduction_month: event.target.value }))} dir="ltr" />
          </div>
          <div>
            <label htmlFor="edit-advance-status" className="mb-1 block text-sm font-medium">الحالة</label>
            <Select value={form.status} onValueChange={(status) => setForm((current) => ({ ...current, status: status as AdvanceStatus }))}>
              <SelectTrigger id="edit-advance-status"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="active">نشطة</SelectItem><SelectItem value="completed">مكتملة</SelectItem></SelectContent>
            </Select>
          </div>
          <div className="col-span-2">
            <ResizableTextarea
              label="ملاحظات"
              id="edit-advance-note"
              value={form.note}
              onChange={(event) => setForm((current) => ({ ...current, note: event.target.value }))}
              resizeMode="vertical"
              minHeight={70}
            />
          </div>
          <div className="col-span-2">
            <label htmlFor="edit-advance-file" className="mb-1 block text-sm font-medium">المرفق الحالي / تعديل المرفق</label>
            <div className="flex items-center gap-2">
              <Input id="edit-advance-file" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="h-9 flex-1 text-xs" inputClassName="file:h-full file:border-0 file:bg-transparent file:text-xs file:font-medium file:text-foreground" onChange={(event) => setFile(event.target.files?.[0] || null)} />
              {advance.attachment_url && !file ? <Button type="button" variant="outline" size="sm" className="h-9 gap-1.5" onClick={openAttachment}><ExternalLink size={14} /> عرض</Button> : null}
            </div>
          </div>
        </div>
        <DialogFooter className="mt-4 gap-2">
          <Button variant="outline" onClick={onClose}>إلغاء</Button>
          <Button onClick={handleSave} disabled={saving}>{saving ? 'جاري الحفظ...' : 'حفظ التعديلات'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
