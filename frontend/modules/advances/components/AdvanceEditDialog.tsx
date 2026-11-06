import { useRef, useState, type Dispatch, type SetStateAction, type RefObject, type ReactNode } from 'react';
import { DiscardChangesDialog } from '@shared/components/DiscardChangesDialog';
import { useTranslation } from 'react-i18next';
import { Edit, ExternalLink } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@shared/components/ui/dialog';
import { Input } from '@shared/components/ui/input';
import { FilePicker } from '@shared/components/ui/file-picker';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { ResizableTextarea } from '@shared/components/ui/resizable-textarea';
import { toast } from '@shared/components/ui/sonner';
import { FieldError, fieldErrorProps } from '@shared/components/ui/field-error';
import { logError } from '@shared/lib/logger';
import { advanceService } from '@services/advanceService';
import { getErrorMessage } from '@services/serviceError';
import { storageService } from '@services/storageService';
import type { AdvanceStatus, EditAdvanceModalProps } from '../types/advance.types';
import { advanceEditPayload, advanceEditSnapshot, initialAdvanceEditForm, isValidAdvanceAmount, uploadAdvanceAttachment } from '../lib/advanceForms';

const EDIT_TOAST_OPTIONS = { id: 'advance-edit', position: 'bottom-center', duration: 8000 } as const;

export function EditAdvanceModal({ advance, onClose, onSaved }: Readonly<EditAdvanceModalProps>) {
  const { t, i18n } = useTranslation();
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [needsReview, setNeedsReview] = useState(false);
  const [form, setForm] = useState(() => initialAdvanceEditForm(advance));
  const [amountError, setAmountError] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);

  const amountRef = useRef<HTMLInputElement>(null);
  const [discardOpen, setDiscardOpen] = useState(false);
  const requestClose = () => {
    if (savingRef.current) return;
    const dirty = file !== null || JSON.stringify(form) !== JSON.stringify(initialAdvanceEditForm(advance));
    if (dirty) setDiscardOpen(true);
    else onClose();
  };

  const reportSaveFailure = (error: unknown, submitted: boolean) => {
    logError('[Advances] save installments failed', error);
    if (submitted) setNeedsReview(true);
    toast.error(t(submitted ? 'advanceEditUnconfirmed' : 'advanceOperationError'), {
      ...EDIT_TOAST_OPTIONS,
      description: submitted ? t('advanceEditReviewRequired') : getErrorMessage(error, t('advanceUnexpectedError')),
    });
  };

  const finishSave = () => {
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

  const handleSave = async () => {
    if (savingRef.current || needsReview) return;
    const amount = Number(form.amount);
    if (!isValidAdvanceAmount(form.amount, amount)) {
      setAmountError(t('advanceInvalidAmount'));
      amountRef.current?.focus();
      return;
    }
    setAmountError(null);
    savingRef.current = true;
    setSaving(true);
    let submitted = false;
    try {
      const attachmentUrl = await uploadAdvanceAttachment(advance.employee_id, file, advance.attachment_url);
      const expected = advanceEditSnapshot(advance);
      const payload = advanceEditPayload(advance, form, amount, attachmentUrl);
      submitted = true;
      await advanceService.editWithInstallments(advance.id, payload, expected);
    } catch (error) {
      reportSaveFailure(error, submitted);
      return;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
    finishSave();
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
    <Dialog open onOpenChange={(open) => !open && requestClose()}>
      <DialogContent className="advances-dialog max-w-lg" dir={i18n.dir()}>
    <DiscardChangesDialog open={discardOpen} onOpenChange={setDiscardOpen} onDiscard={() => { setDiscardOpen(false); onClose(); }} />

        <AdvanceEditHeading advance={advance} />
        <AdvanceEditFields form={form} setForm={setForm} amountRef={amountRef} amountError={amountError}
          onAmountChange={(amount) => { setForm((current) => ({ ...current, amount })); setAmountError(null); }}>
          <AdvanceEditAttachment attachmentUrl={advance.attachment_url} file={file} onFileChange={setFile} onOpen={openAttachment} />
        </AdvanceEditFields>
        <DialogFooter className="mt-4 gap-2">
          <Button variant="outline" onClick={requestClose}>{t('cancel')}</Button>
          <Button onClick={handleSave} disabled={saving || needsReview}>{saving ? t('saving') : t('saveChanges')}</Button>
        </DialogFooter>
        {needsReview ? <p role="alert" className="text-sm text-destructive">{t('advanceEditReviewRequired')}</p> : null}
      </DialogContent>
    </Dialog>
  );
}

function AdvanceEditFields({ form, setForm, amountRef, amountError, onAmountChange, children }: Readonly<{
  form: ReturnType<typeof initialAdvanceEditForm>;
  setForm: Dispatch<SetStateAction<ReturnType<typeof initialAdvanceEditForm>>>;
  amountRef: RefObject<HTMLInputElement>;
  amountError: string | null;
  onAmountChange: (amount: string) => void;
  children: ReactNode;
}>) {
  const { t } = useTranslation();
  return (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="col-span-full">
            <label id="edit-advance-amount-label" htmlFor="edit-advance-amount" className="mb-1 block text-sm font-medium">{t('advanceTotalAmount', { currency: t('currencySar') })}</label>
            <Input id="edit-advance-amount" ref={amountRef} type="number" value={form.amount} onChange={(event) => { onAmountChange(event.target.value); }} {...fieldErrorProps('edit-advance-amount', amountError)} />
            <FieldError id="edit-advance-amount" message={amountError} />
          </div>
          <div>
            <label id="edit-advance-date-label" htmlFor="edit-advance-date" className="mb-1 block text-sm font-medium">{t('advanceDisbursementDate')}</label>
            <Input id="edit-advance-date" type="date" value={form.disbursement_date} onChange={(event) => setForm((current) => ({ ...current, disbursement_date: event.target.value }))} />
          </div>
          <div>
            <label id="edit-advance-first-month-label" htmlFor="edit-advance-first-month" className="mb-1 block text-sm font-medium">{t('advanceFirstDeductionMonth')}</label>
            <Input id="edit-advance-first-month" type="month" value={form.first_deduction_month} onChange={(event) => setForm((current) => ({ ...current, first_deduction_month: event.target.value }))} dir="ltr" />
          </div>
          <AdvanceEditStatus status={form.status} onChange={(status) => setForm((current) => ({ ...current, status }))} />
          <div className="col-span-full">
            <ResizableTextarea
              label={t('notes')}
              id="edit-advance-note"
              value={form.note}
              onChange={(event) => setForm((current) => ({ ...current, note: event.target.value }))}
              resizeMode="vertical"
              minHeight={70}
            />
          </div>
          {children}
        </div>
  );
}

function AdvanceEditStatus({ status, onChange }: Readonly<{ status: AdvanceStatus; onChange: (status: AdvanceStatus) => void }>) {
  const { t } = useTranslation();
  return (
          <div>
            <label id="edit-advance-status-label" htmlFor="edit-advance-status" className="mb-1 block text-sm font-medium">{t('status')}</label>
            <Select value={status} onValueChange={(value) => onChange(value as AdvanceStatus)}>
              <SelectTrigger id="edit-advance-status"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="active">{t('advanceStatusActive')}</SelectItem><SelectItem value="completed">{t('advanceStatusCompleted')}</SelectItem></SelectContent>
            </Select>
          </div>
  );
}

function AdvanceEditHeading({ advance }: Readonly<Pick<EditAdvanceModalProps, 'advance'>>) {
  const { t } = useTranslation();
  return <DialogHeader><DialogTitle className="flex items-center gap-1.5"><Edit size={15} aria-hidden /> {t('advanceEditTitle', { name: advance.employees?.name ?? '' })}</DialogTitle></DialogHeader>;
}

function AdvanceEditAttachment({ attachmentUrl, file, onFileChange, onOpen }: Readonly<{
  attachmentUrl: string | null | undefined;
  file: File | null;
  onFileChange: (file: File | null) => void;
  onOpen: () => Promise<void>;
}>) {
  const { t } = useTranslation();
  return <div className="col-span-full">
    <label id="edit-advance-file-label" htmlFor="edit-advance-file" className="mb-1 block text-sm font-medium">{t('advanceEditAttachment')}</label>
    <div className="flex items-center gap-2">
      <FilePicker id="edit-advance-file" accept="image/jpeg,image/png,image/webp,application/pdf" className="flex-1" file={file} onChange={onFileChange} />
      {attachmentUrl && !file ? <Button type="button" variant="outline" size="sm" className="h-[38px] gap-1.5" onClick={onOpen}><ExternalLink size={14} /> {t('view')}</Button> : null}
    </div>
  </div>;
}
