import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Edit, ExternalLink } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@shared/components/ui/dialog';
import { Input } from '@shared/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { ResizableTextarea } from '@shared/components/ui/resizable-textarea';
import { toast } from '@shared/components/ui/sonner';
import { logError } from '@shared/lib/logger';
import { advanceService, type AdvanceEditFields, type AdvanceEditSnapshot } from '@services/advanceService';
import { getErrorMessage } from '@services/serviceError';
import { storageService } from '@services/storageService';
import type { AdvanceStatus, EditAdvanceModalProps } from '../types/advance.types';

const EDIT_TOAST_OPTIONS = { id: 'advance-edit', position: 'bottom-center', duration: 8000 } as const;

export function EditAdvanceModal({ advance, onClose, onSaved }: Readonly<EditAdvanceModalProps>) {
  const { t, i18n } = useTranslation();
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [needsReview, setNeedsReview] = useState(false);
  const [form, setForm] = useState({
    amount: advance.amount.toString(),
    disbursement_date: advance.disbursement_date,
    first_deduction_month: advance.first_deduction_month,
    status: advance.status,
    note: advance.note ?? '',
  });
  const [file, setFile] = useState<File | null>(null);

  const handleSave = async () => {
    if (savingRef.current || needsReview) return;
    const amount = Number(form.amount);
    if (!/^\d+(?:\.\d{1,2})?$/.test(form.amount) || amount <= 0 || amount > 99999999.99) {
      toast.error(t('advanceInvalidAmount'), EDIT_TOAST_OPTIONS);
      return;
    }
    savingRef.current = true;
    setSaving(true);
    let submitted = false;
    try {
      let attachmentUrl = advance.attachment_url;
      if (file) {
        const extension = file.name.split('.').pop();
        attachmentUrl = await storageService.uploadFile('advance-attachments', `${advance.employee_id}-${Date.now()}.${extension}`, file);
      }

      const expected: AdvanceEditSnapshot = {
        amount: advance.amount, monthly_amount: advance.monthly_amount,
        total_installments: advance.total_installments, first_deduction_month: advance.first_deduction_month,
        disbursement_date: advance.disbursement_date, status: advance.status,
        note: advance.note, attachment_url: advance.attachment_url ?? null,
      };
      const payload: AdvanceEditFields = {
        amount,
        disbursement_date: form.disbursement_date,
        monthly_amount: advance.monthly_amount,
        first_deduction_month: form.first_deduction_month,
        status: form.status,
        note: form.note || null,
        attachment_url: attachmentUrl ?? null,
      };
      submitted = true;
      await advanceService.editWithInstallments(advance.id, payload, expected);
    } catch (error) {
      logError('[Advances] save installments failed', error);
      if (submitted) setNeedsReview(true);
      toast.error(t(submitted ? 'advanceEditUnconfirmed' : 'advanceOperationError'), {
        ...EDIT_TOAST_OPTIONS,
        description: submitted ? t('advanceEditReviewRequired') : getErrorMessage(error, t('advanceUnexpectedError')),
      });
      return;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
    try {
      toast.success(t('advanceUpdated'), EDIT_TOAST_OPTIONS);
      onSaved();
      onClose();
    } catch (error) {
      logError('[Advances] refresh after edit failed', error);
      setNeedsReview(true);
      toast.success(t('advanceUpdated'), { ...EDIT_TOAST_OPTIONS, description: t('advanceEditReviewRequired') });
    }
  };

  const openAttachment = async () => {
    if (!advance.attachment_url) return;
    try {
      const url = await storageService.createSignedUrl('advance-attachments', advance.attachment_url);
      window.open(url, '_blank');
    } catch {
      toast.error(t('advanceAttachmentFailed'), EDIT_TOAST_OPTIONS);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="advances-dialog max-w-lg" dir={i18n.dir()}>
        <DialogHeader><DialogTitle className="flex items-center gap-1.5"><Edit size={15} aria-hidden /> {t('advanceEditTitle', { name: advance.employees?.name ?? '' })}</DialogTitle></DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2">
            <label htmlFor="edit-advance-amount" className="mb-1 block text-sm font-medium">{t('advanceTotalAmount', { currency: t('currencySar') })}</label>
            <Input id="edit-advance-amount" type="number" value={form.amount} onChange={(event) => setForm((current) => ({ ...current, amount: event.target.value }))} />
          </div>
          <div>
            <label htmlFor="edit-advance-date" className="mb-1 block text-sm font-medium">{t('advanceDisbursementDate')}</label>
            <Input id="edit-advance-date" type="date" value={form.disbursement_date} onChange={(event) => setForm((current) => ({ ...current, disbursement_date: event.target.value }))} />
          </div>
          <div>
            <label htmlFor="edit-advance-first-month" className="mb-1 block text-sm font-medium">{t('advanceFirstDeductionMonth')}</label>
            <Input id="edit-advance-first-month" type="month" value={form.first_deduction_month} onChange={(event) => setForm((current) => ({ ...current, first_deduction_month: event.target.value }))} dir="ltr" />
          </div>
          <div>
            <label htmlFor="edit-advance-status" className="mb-1 block text-sm font-medium">{t('status')}</label>
            <Select value={form.status} onValueChange={(status) => setForm((current) => ({ ...current, status: status as AdvanceStatus }))}>
              <SelectTrigger id="edit-advance-status"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="active">{t('advanceStatusActive')}</SelectItem><SelectItem value="completed">{t('advanceStatusCompleted')}</SelectItem></SelectContent>
            </Select>
          </div>
          <div className="col-span-2">
            <ResizableTextarea
              label={t('notes')}
              id="edit-advance-note"
              value={form.note}
              onChange={(event) => setForm((current) => ({ ...current, note: event.target.value }))}
              resizeMode="vertical"
              minHeight={70}
            />
          </div>
          <div className="col-span-2">
            <label htmlFor="edit-advance-file" className="mb-1 block text-sm font-medium">{t('advanceEditAttachment')}</label>
            <div className="flex items-center gap-2">
              <Input id="edit-advance-file" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="h-9 flex-1 text-xs" inputClassName="file:h-full file:border-0 file:bg-transparent file:text-xs file:font-medium file:text-foreground" onChange={(event) => setFile(event.target.files?.[0] || null)} />
              {advance.attachment_url && !file ? <Button type="button" variant="outline" size="sm" className="h-9 gap-1.5" onClick={openAttachment}><ExternalLink size={14} /> {t('view')}</Button> : null}
            </div>
          </div>
        </div>
        <DialogFooter className="mt-4 gap-2">
          <Button variant="outline" onClick={onClose}>{t('cancel')}</Button>
          <Button onClick={handleSave} disabled={saving || needsReview}>{saving ? t('saving') : t('saveChanges')}</Button>
        </DialogFooter>
        {needsReview ? <p role="alert" className="text-sm text-destructive">{t('advanceEditReviewRequired')}</p> : null}
      </DialogContent>
    </Dialog>
  );
}
