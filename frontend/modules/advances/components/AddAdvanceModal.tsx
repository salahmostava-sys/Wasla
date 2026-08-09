import { useState } from 'react';
import { Check, X } from 'lucide-react';
import { Input } from '@shared/components/ui/input';
import { Button } from '@shared/components/ui/button';
import { advanceService } from '@services/advanceService';
import type { AdvancePayload } from '@services/advanceService';
import { storageService } from '@services/storageService';
import { useToast } from '@shared/hooks/use-toast';
import { format } from 'date-fns';
import { logError } from '@shared/lib/logger';
import type {
  InlineRowProps,
} from '@modules/advances/types/advance.types';
import { getErrorMessage } from '@services/serviceError';
import { buildInstallmentsPayload } from '@modules/advances/types/advance.types';
export const InlineRowEntry = ({ employeeId, onSaved, onCancel }: Readonly<InlineRowProps>) => {
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    amount: '', disbursement_date: format(new Date(), 'yyyy-MM-dd'),
    first_deduction_month: format(new Date(), 'yyyy-MM'), note: '',
  });
  const [file, setFile] = useState<File | null>(null);

  /** قسط واحد بكامل المبلغ (بدون حقل قسط شهري منفصل) */
  const projectedInstallments = 1;

  const saveAdvance = async () => {
    if (!form.amount || !form.disbursement_date || !form.first_deduction_month)
      return toast({ title: 'أكمل الحقول المطلوبة', variant: 'destructive' });
    const amt = Number.parseFloat(form.amount);
    if (!Number.isFinite(amt) || amt <= 0)
      return toast({ title: 'أدخل مبلغاً صحيحاً', variant: 'destructive' });
    setSaving(true);
    try {
      let attachment_url = null;
      if (file) {
        const ext = file.name.split('.').pop();
        const fileName = `${employeeId}-${Date.now()}.${ext}`;
        attachment_url = await storageService.uploadFile('advance-attachments', fileName, file);
      }

      const payload: AdvancePayload = {
        employee_id: employeeId, amount: amt,
        monthly_amount: amt, total_installments: projectedInstallments,
        disbursement_date: form.disbursement_date, first_deduction_month: form.first_deduction_month,
        note: form.note || null, status: 'active',
        attachment_url,
      };
      const adv = await advanceService.create(payload);
      if (!adv) return toast({ title: 'حدث خطأ', description: 'لم يُرجع الخادم بيانات السلفة', variant: 'destructive' });
      const installments = buildInstallmentsPayload(
        adv.id,
        form.first_deduction_month,
        Number.parseFloat(form.amount),
        projectedInstallments
      );
      if (installments.length > 0) await advanceService.createInstallments(installments);
      toast({ title: 'تم إضافة السلفة' });
      onSaved();
    } catch (e) {
      logError('[Advances] load employees failed', e);
      const message = getErrorMessage(e, 'حدث خطأ غير متوقع');
      toast({ title: 'حدث خطأ', description: message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="border-b border-border/50 bg-primary/5 rounded-lg animate-in fade-in duration-150 px-3 py-3">
      <p className="text-xs font-medium text-foreground mb-3">إضافة سلفة</p>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        <div>
          <label htmlFor="quick-advance-amount" className="text-[11px] text-muted-foreground mb-1 block">المبلغ (ر.س) *</label>
          <Input id="quick-advance-amount" type="number" className="h-7 text-xs" value={form.amount} onChange={e => setForm(p => ({ ...p, amount: e.target.value }))} placeholder="0" />
        </div>
        <div>
          <label htmlFor="quick-advance-date" className="text-[11px] text-muted-foreground mb-1 block">تاريخ الصرف *</label>
          <Input id="quick-advance-date" type="date" className="h-7 text-xs" value={form.disbursement_date} onChange={e => setForm(p => ({ ...p, disbursement_date: e.target.value }))} />
        </div>
        <div>
          <label htmlFor="quick-advance-month" className="text-[11px] text-muted-foreground mb-1 block">أول شهر خصم *</label>
          <Input id="quick-advance-month" type="month" className="h-7 text-xs" value={form.first_deduction_month} onChange={e => setForm(p => ({ ...p, first_deduction_month: e.target.value }))} dir="ltr" />
        </div>
        <div className="sm:col-span-3">
          <label htmlFor="quick-advance-note" className="text-[11px] text-muted-foreground mb-1 block">ملاحظات</label>
          <Input id="quick-advance-note" className="h-7 text-xs" value={form.note} onChange={e => setForm(p => ({ ...p, note: e.target.value }))} placeholder="سبب السلفة..." />
        </div>
        <div className="sm:col-span-3">
          <label htmlFor="quick-advance-file" className="text-[11px] text-muted-foreground mb-1 block">المرفق (اختياري)</label>
          <Input id="quick-advance-file" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="h-7 text-xs" inputClassName="file:h-full file:bg-transparent file:text-foreground file:text-xs file:font-medium file:border-0" onChange={e => setFile(e.target.files?.[0] || null)} />
        </div>
      </div>
      <div className="flex gap-2 mt-3 justify-end">
        <Button size="sm" className="h-7 text-xs gap-1" onClick={saveAdvance} disabled={saving}>
          <Check size={12} /> {saving ? '...' : 'حفظ'}
        </Button>
        <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={onCancel}>
          <X size={12} /> إلغاء
        </Button>
      </div>
    </div>
  );
};
