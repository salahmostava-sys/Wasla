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
import { FilePicker } from '@shared/components/ui/file-picker';
import { toast } from '@shared/components/ui/sonner';
import { FieldError, fieldErrorProps } from '@shared/components/ui/field-error';
import { useTl } from '@app/i18n/literals';
import { logError } from '@shared/lib/logger';
import { getErrorMessage } from '@services/serviceError';
import type { InlineRowProps } from '@modules/advances/types/advance.types';
import { format } from 'date-fns';

const FIELD_LABEL = 'mb-1.5 block text-xs font-medium text-muted-foreground';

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
    <section
      aria-labelledby="quick-advance-title"
      className="rounded-xl border border-border bg-card p-4 animate-in fade-in duration-150"
    >
      <h3 id="quick-advance-title" className="mb-4 text-sm font-semibold text-foreground">{t('advanceAdd')}</h3>
      <div className="grid grid-cols-1 gap-x-3 gap-y-4 sm:grid-cols-3">
        <div className="min-w-0">
          <label
            id="quick-advance-amount-label" htmlFor="quick-advance-amount"
            className={FIELD_LABEL}
          >
            {t('advanceAmount', { currency: t('currencySar') })} <span className="text-destructive" aria-hidden>*</span>
          </label>
          <Input
            id="quick-advance-amount"
            type="number"
            inputMode="decimal"
            dir="ltr"
            className="text-start tabular-nums"
            value={form.amount}
            onChange={(e) => { setForm((p) => ({ ...p, amount: e.target.value })); clearFieldError('amount'); }}
            placeholder="0"
            {...fieldErrorProps('quick-advance-amount', amountError)}
          />
          <FieldError id="quick-advance-amount" message={amountError} />
        </div>
        <div className="min-w-0">
          <label id="quick-advance-date-label" htmlFor="quick-advance-date" className={FIELD_LABEL}>
            {t('advanceDisbursementDate')} <span className="text-destructive" aria-hidden>*</span>
          </label>
          <Input
            id="quick-advance-date"
            type="date"
            value={form.disbursement_date}
            onChange={(e) => { setForm((p) => ({ ...p, disbursement_date: e.target.value })); clearFieldError('disbursement_date'); }}
            {...fieldErrorProps('quick-advance-date', dateError)}
          />
          <FieldError id="quick-advance-date" message={dateError} />
        </div>
        <div className="min-w-0">
          <label id="quick-advance-month-label" htmlFor="quick-advance-month" className={FIELD_LABEL}>
            {t('advanceFirstDeductionMonth')} <span className="text-destructive" aria-hidden>*</span>
          </label>
          <Input
            id="quick-advance-month"
            type="month"
            value={form.first_deduction_month}
            onChange={(e) => { setForm((p) => ({ ...p, first_deduction_month: e.target.value })); clearFieldError('first_deduction_month'); }}
            dir="ltr"
            {...fieldErrorProps('quick-advance-month', monthError)}
          />
          <FieldError id="quick-advance-month" message={monthError} />
        </div>
        <div className="min-w-0 sm:col-span-2">
          <label id="quick-advance-note-label" htmlFor="quick-advance-note" className={FIELD_LABEL}>
            {t('notes')}
          </label>
          <Input
            id="quick-advance-note"
            value={form.note}
            onChange={(e) => setForm((p) => ({ ...p, note: e.target.value }))}
            placeholder={t('advanceReasonPlaceholder')}
          />
        </div>
        <div className="min-w-0">
          <label id="quick-advance-file-label" htmlFor="quick-advance-file" className={FIELD_LABEL}>
            {t('advanceAttachmentOptional')}
          </label>
          <FilePicker
            id="quick-advance-file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            file={file}
            onChange={setFile}
          />
        </div>
      </div>
      <div className="mt-4 flex justify-end gap-2 border-t border-border pt-4">
        <Button variant="outline" className="gap-1.5" onClick={onCancel}>
          <X size={14} aria-hidden /> {t('cancel')}
        </Button>
        <Button
          className="gap-1.5"
          onClick={saveAdvance}
          disabled={saving || needsReview}
        >
          <Check size={14} aria-hidden /> {saving ? t('saving') : t('save')}
        </Button>
      </div>
      {needsReview ? (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {t('advanceQuickReviewRequired')}
        </p>
      ) : null}
    </section>
  );
};
