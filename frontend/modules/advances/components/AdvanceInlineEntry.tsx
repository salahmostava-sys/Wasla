import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, X } from 'lucide-react';

import { advanceService } from '@services/advanceService';
import {
  quickAdvancePayload,
  quickAdvanceFieldErrors,
  type QuickAdvanceFieldErrors,
  uploadAdvanceAttachment,
} from '../lib/advanceForms';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { toast } from '@shared/components/ui/sonner';
import { FieldError, fieldErrorProps } from '@shared/components/ui/field-error';
import { useTl } from '@app/i18n/literals';
import { logError } from '@shared/lib/logger';
import { getErrorMessage } from '@services/serviceError';
import type { InlineRowProps } from '@modules/advances/types/advance.types';
import { format } from 'date-fns';

const QUICK_TOAST_OPTIONS = {
  id: 'advance-create',
  position: 'bottom-center',
  duration: 8000,
} as const;

export const AdvanceInlineEntry = ({ employeeId, onSaved, onCancel }: Readonly<InlineRowProps>) => {
  const { t } = useTranslation();
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const requestId = useRef<string | null>(null);
  const [needsReview, setNeedsReview] = useState(false);
  const [form, setForm] = useState({
    amount: '',
    disbursement_date: format(new Date(), 'yyyy-MM-dd'),
    first_deduction_month: format(new Date(), 'yyyy-MM'),
    note: '',
  });
  const [file, setFile] = useState<File | null>(null);
  const [fieldErrors, setFieldErrors] = useState<QuickAdvanceFieldErrors>({});
  const tl = useTl();
  const fieldMessage = (key: keyof QuickAdvanceFieldErrors, required: string) => {
    if (!fieldErrors[key]) return null;
    return fieldErrors[key] === 'invalid' ? t('advanceInvalidAmount') : required;
  };
  const amountError = fieldMessage('amount', tl('أدخل مبلغ السلفة'));
  const dateError = fieldMessage('disbursement_date', tl('اختر تاريخ الصرف'));
  const monthError = fieldMessage('first_deduction_month', tl('اختر شهر أول خصم'));
  const clearFieldError = (key: keyof QuickAdvanceFieldErrors) => setFieldErrors((prev) => ({ ...prev, [key]: undefined }));

  const reportSaveFailure = (error: unknown, submitted: boolean) => {
    logError('[Advances] create advance failed', error);
    if (submitted) setNeedsReview(true);
    toast.error(t(submitted ? 'advanceEditUnconfirmed' : 'advanceOperationError'), {
      ...QUICK_TOAST_OPTIONS,
      description: submitted
        ? t('advanceQuickReviewRequired')
        : getErrorMessage(error, t('advanceUnexpectedError')),
    });
  };

  const getRequestId = () => {
    requestId.current ??= crypto.randomUUID();
    return requestId.current;
  };

  const saveAdvance = async () => {
    if (savingRef.current || needsReview) return;
    const errors = quickAdvanceFieldErrors(form);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;
    const amount = Number.parseFloat(form.amount);
    savingRef.current = true;
    setSaving(true);
    let submitted = false;
    try {
      const attachmentUrl = await uploadAdvanceAttachment(employeeId, file, null);
      const payload = quickAdvancePayload(employeeId, form, amount, attachmentUrl);
      const id = getRequestId();
      submitted = true;
      await advanceService.createWithInstallments(id, payload);
    } catch (e) {
      reportSaveFailure(e, submitted);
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
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div>
          <label
            id="quick-advance-amount-label" htmlFor="quick-advance-amount"
            className="text-xs text-muted-foreground mb-1 block"
          >
            {t('advanceAmount', { currency: t('currencySar') })} *
          </label>
          <Input
            id="quick-advance-amount"
            type="number"
            className="h-7 text-xs"
            value={form.amount}
            onChange={(e) => { setForm((p) => ({ ...p, amount: e.target.value })); clearFieldError('amount'); }}
            placeholder="0"
            {...fieldErrorProps('quick-advance-amount', amountError)}
          />
          <FieldError id="quick-advance-amount" message={amountError} />
        </div>
        <div>
          <label id="quick-advance-date-label" htmlFor="quick-advance-date" className="text-xs text-muted-foreground mb-1 block">
            {t('advanceDisbursementDate')} *
          </label>
          <Input
            id="quick-advance-date"
            type="date"
            className="h-7 text-xs"
            value={form.disbursement_date}
            onChange={(e) => { setForm((p) => ({ ...p, disbursement_date: e.target.value })); clearFieldError('disbursement_date'); }}
            {...fieldErrorProps('quick-advance-date', dateError)}
          />
          <FieldError id="quick-advance-date" message={dateError} />
        </div>
        <div>
          <label id="quick-advance-month-label" htmlFor="quick-advance-month" className="text-xs text-muted-foreground mb-1 block">
            {t('advanceFirstDeductionMonth')} *
          </label>
          <Input
            id="quick-advance-month"
            type="month"
            className="h-7 text-xs"
            value={form.first_deduction_month}
            onChange={(e) => { setForm((p) => ({ ...p, first_deduction_month: e.target.value })); clearFieldError('first_deduction_month'); }}
            dir="ltr"
            {...fieldErrorProps('quick-advance-month', monthError)}
          />
          <FieldError id="quick-advance-month" message={monthError} />
        </div>
        <div className="sm:col-span-3">
          <label id="quick-advance-note-label" htmlFor="quick-advance-note" className="text-xs text-muted-foreground mb-1 block">
            {t('notes')}
          </label>
          <Input
            id="quick-advance-note"
            className="h-7 text-xs"
            value={form.note}
            onChange={(e) => setForm((p) => ({ ...p, note: e.target.value }))}
            placeholder={t('advanceReasonPlaceholder')}
          />
        </div>
        <div className="sm:col-span-3">
          <label id="quick-advance-file-label" htmlFor="quick-advance-file" className="text-xs text-muted-foreground mb-1 block">
            {t('advanceAttachmentOptional')}
          </label>
          <Input
            id="quick-advance-file"
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            className="h-7 text-xs"
            inputClassName="file:h-full file:bg-transparent file:text-foreground file:text-xs file:font-medium file:border-0"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
          />
        </div>
      </div>
      <div className="flex gap-2 mt-3 justify-end">
        <Button
          size="sm"
          className="h-7 text-xs gap-1"
          onClick={saveAdvance}
          disabled={saving || needsReview}
        >
          <Check size={12} /> {saving ? t('saving') : t('save')}
        </Button>
        <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={onCancel}>
          <X size={12} /> {t('cancel')}
        </Button>
      </div>
      {needsReview ? (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {t('advanceQuickReviewRequired')}
        </p>
      ) : null}
    </div>
  );
};
