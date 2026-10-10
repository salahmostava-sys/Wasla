import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, X } from 'lucide-react';

import { advanceService } from '@services/advanceService';
import type { AdvancePayload } from '@services/advanceService';
import { storageService } from '@services/storageService';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { toast } from '@shared/components/ui/sonner';
import { logError } from '@shared/lib/logger';
import { getErrorMessage } from '@services/serviceError';
import type { InlineRowProps } from '@modules/advances/types/advance.types';
import { format } from 'date-fns';

const QUICK_ADVANCE_INSTALLMENTS = 1;
const QUICK_TOAST_OPTIONS = { id: 'advance-create', position: 'bottom-center', duration: 8000 } as const;

export const AdvanceInlineEntry = ({ employeeId, onSaved, onCancel }: Readonly<InlineRowProps>) => {
  const { t } = useTranslation();
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const requestId = useRef<string | null>(null);
  const [needsReview, setNeedsReview] = useState(false);
  const [form, setForm] = useState({
    amount: '', disbursement_date: format(new Date(), 'yyyy-MM-dd'),
    first_deduction_month: format(new Date(), 'yyyy-MM'), note: '',
  });
  const [file, setFile] = useState<File | null>(null);

  const saveAdvance = async () => {
    if (savingRef.current || needsReview) return;
    if (!form.amount || !form.disbursement_date || !form.first_deduction_month)
      return toast.error(t('advanceRequiredFields'), QUICK_TOAST_OPTIONS);
    const amount = Number.parseFloat(form.amount);
    if (!/^\d+(?:\.\d{1,2})?$/.test(form.amount) || !Number.isFinite(amount) || amount <= 0 || amount > 99999999.99)
      return toast.error(t('advanceInvalidAmount'), QUICK_TOAST_OPTIONS);
    savingRef.current = true;
    setSaving(true);
    let submitted = false;
    try {
      let attachmentUrl = null;
      if (file) {
        const ext = file.name.split('.').pop();
        const fileName = `${employeeId}-${Date.now()}.${ext}`;
        attachmentUrl = await storageService.uploadFile('advance-attachments', fileName, file);
      }

      const payload: AdvancePayload = {
        employee_id: employeeId, amount,
        monthly_amount: amount, total_installments: QUICK_ADVANCE_INSTALLMENTS,
        disbursement_date: form.disbursement_date, first_deduction_month: form.first_deduction_month,
        note: form.note || null, status: 'active',
        attachment_url: attachmentUrl,
      };
      requestId.current ??= crypto.randomUUID();
      submitted = true;
      await advanceService.createWithInstallments(requestId.current, payload);
    } catch (e) {
      logError('[Advances] create advance failed', e);
      if (submitted) setNeedsReview(true);
      toast.error(t(submitted ? 'advanceEditUnconfirmed' : 'advanceOperationError'), {
        ...QUICK_TOAST_OPTIONS,
        description: submitted ? t('advanceQuickReviewRequired') : getErrorMessage(e, t('advanceUnexpectedError')),
      });
      return;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
    toast.success(t('advanceAdded'), QUICK_TOAST_OPTIONS);
    onSaved();
  };

  return (
    <div className="border-b border-border/50 bg-primary/5 rounded-lg animate-in fade-in duration-150 px-3 py-3">
      <p className="text-xs font-medium text-foreground mb-3">{t('advanceAdd')}</p>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        <div>
          <label htmlFor="quick-advance-amount" className="text-xs text-muted-foreground mb-1 block">{t('advanceAmount', { currency: t('currencySar') })} *</label>
          <Input id="quick-advance-amount" type="number" className="h-7 text-xs" value={form.amount} onChange={e => setForm(p => ({ ...p, amount: e.target.value }))} placeholder="0" />
        </div>
        <div>
          <label htmlFor="quick-advance-date" className="text-xs text-muted-foreground mb-1 block">{t('advanceDisbursementDate')} *</label>
          <Input id="quick-advance-date" type="date" className="h-7 text-xs" value={form.disbursement_date} onChange={e => setForm(p => ({ ...p, disbursement_date: e.target.value }))} />
        </div>
        <div>
          <label htmlFor="quick-advance-month" className="text-xs text-muted-foreground mb-1 block">{t('advanceFirstDeductionMonth')} *</label>
          <Input id="quick-advance-month" type="month" className="h-7 text-xs" value={form.first_deduction_month} onChange={e => setForm(p => ({ ...p, first_deduction_month: e.target.value }))} dir="ltr" />
        </div>
        <div className="sm:col-span-3">
          <label htmlFor="quick-advance-note" className="text-xs text-muted-foreground mb-1 block">{t('notes')}</label>
          <Input id="quick-advance-note" className="h-7 text-xs" value={form.note} onChange={e => setForm(p => ({ ...p, note: e.target.value }))} placeholder={t('advanceReasonPlaceholder')} />
        </div>
        <div className="sm:col-span-3">
          <label htmlFor="quick-advance-file" className="text-xs text-muted-foreground mb-1 block">{t('advanceAttachmentOptional')}</label>
          <Input id="quick-advance-file" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="h-7 text-xs" inputClassName="file:h-full file:bg-transparent file:text-foreground file:text-xs file:font-medium file:border-0" onChange={e => setFile(e.target.files?.[0] || null)} />
        </div>
      </div>
      <div className="flex gap-2 mt-3 justify-end">
        <Button size="sm" className="h-7 text-xs gap-1" onClick={saveAdvance} disabled={saving || needsReview}>
          <Check size={12} /> {saving ? t('saving') : t('save')}
        </Button>
        <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={onCancel}>
          <X size={12} /> {t('cancel')}
        </Button>
      </div>
      {needsReview ? <p role="alert" className="mt-2 text-sm text-destructive">{t('advanceQuickReviewRequired')}</p> : null}
    </div>
  );
};
