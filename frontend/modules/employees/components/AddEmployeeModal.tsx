import { useState, useCallback, useEffect, type MouseEvent } from 'react';
import { useBlocker } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@shared/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@shared/components/ui/alert-dialog';
import { useToast } from '@shared/hooks/use-toast';
import { FormProvider, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { zodResolver } from '@hookform/resolvers/zod';
import { getErrorMessage } from '@shared/lib/query';
import { logError } from '@shared/lib/logger';
import { useLanguage } from '@app/providers/LanguageContext';
import {
  AddEmployeeModalProps as Props,
  EmployeeData,
  STEPS,
} from './add-modal/addEmployee.types';
import {
  employeeFormSchema,
  EmployeeFormInput,
  EmployeeFormValues,
  validateEmployeeStep,
} from './add-modal/addEmployee.schema';
import {
  buildEmployeeDefaultValues,
  buildEmployeePayload,
  clearRemovedDocumentsOnEdit,
  getFooterActionContent,
  rollbackNewEmployeeAfterSaveFailure,
  uploadNewEmployeeDocuments,
  upsertEmployeeAndAudit,
} from './add-modal/addEmployee.utils';
import { StepIndicator } from './add-modal/AddEmployeeComponents';
import { EmployeeBasicInfoStep } from './add-modal/EmployeeBasicInfoStep';
import { EmployeeDocumentsStep } from './add-modal/EmployeeDocumentsStep';
import { EmployeeResidencyStep } from './add-modal/EmployeeResidencyStep';
import { useEmployeeDocumentUploads } from './add-modal/useEmployeeDocumentUploads';
import { useTl } from '@app/i18n/literals';

type DocumentUploads = ReturnType<typeof useEmployeeDocumentUploads>;
type Dir = 'rtl' | 'ltr';

const LAST_STEP = STEPS.length - 1;

const hasPendingDocumentChanges = (uploads: DocumentUploads) =>
  Object.values(uploads.files).some(Boolean) || uploads.removedDocuments.length > 0;

/**
 * Unsaved edits survive neither a route change nor a closed tab: in-app navigation is
 * held for the discard dialog and the browser's own leave prompt covers the tab.
 */
function useDiscardGuard(hasUnsavedChanges: boolean, onClose: () => void) {
  const [askOpen, setAskOpen] = useState(false);
  const navigationBlocker = useBlocker(hasUnsavedChanges);
  const blocked = navigationBlocker.state === 'blocked';

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedChanges]);

  const onOpenChange = (isOpen: boolean) => {
    setAskOpen(isOpen);
    if (!isOpen && blocked) navigationBlocker.reset();
  };

  const discard = (event: MouseEvent) => {
    if (!blocked) {
      onClose();
      return;
    }
    event.preventDefault();
    navigationBlocker.proceed();
  };

  return { open: askOpen || blocked, ask: () => setAskOpen(true), onOpenChange, discard };
}

type SaveOptions = Readonly<{
  editEmployee?: EmployeeData | null;
  documentUploads: DocumentUploads;
  getValues: () => EmployeeFormInput;
  onDone: () => void;
}>;

/** What a failed save must undo: the row it created and the files it uploaded. */
type SaveRollback = { createdEmployeeId: string | null; uploadedDocumentPaths: string[] };

function useEmployeeSave({ editEmployee, documentUploads, getValues, onDone }: SaveOptions) {
  const tl = useTl();
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const isEdit = Boolean(editEmployee);

  const persistEmployee = async (values: EmployeeFormInput, rollback: SaveRollback) => {
    // Validated by `validateStep` before submit, so this is the schema's output shape.
    const payload = buildEmployeePayload(values as EmployeeFormValues, editEmployee);
    const empId = await upsertEmployeeAndAudit(payload, isEdit, editEmployee?.id);
    if (!isEdit) rollback.createdEmployeeId = empId;
    rollback.uploadedDocumentPaths = await uploadNewEmployeeDocuments(
      empId,
      documentUploads.files,
      documentUploads.setUploadState,
    );
    await clearRemovedDocumentsOnEdit(empId, documentUploads.removedDocuments, isEdit);
  };

  const reportSaveFailure = async (err: unknown, rollback: SaveRollback) => {
    logError('[AddEmployeeModal] save failed', err);
    const rollbackFatal = await rollbackNewEmployeeAfterSaveFailure(rollback.createdEmployeeId, rollback.uploadedDocumentPaths, toast);
    if (rollbackFatal) return;
    toast({ title: tl('خطأ في الحفظ'), description: getErrorMessage(err), variant: 'destructive' });
  };

  const save = async () => {
    setSaving(true);
    const rollback: SaveRollback = { createdEmployeeId: null, uploadedDocumentPaths: [] };
    try {
      const values = getValues();
      await persistEmployee(values, rollback);
      toast({
        title: isEdit ? tl('تم تحديث بيانات المندوب') : tl('تم إضافة المندوب بنجاح'),
        description: values.name,
      });
      onDone();
    } catch (err: unknown) {
      await reportSaveFailure(err, rollback);
    } finally {
      setSaving(false);
    }
  };

  return { saving, save };
}

const AddEmployeeModal = ({ onClose, onSuccess, editEmployee }: Readonly<Props>) => {
  const isEdit = Boolean(editEmployee);
  const [step, setStep] = useState(0);
  const { isRTL } = useLanguage();
  const dir: Dir = isRTL ? 'rtl' : 'ltr';

  const formApi = useForm<EmployeeFormInput, unknown, EmployeeFormValues>({
    resolver: zodResolver(employeeFormSchema),
    defaultValues: buildEmployeeDefaultValues(editEmployee),
    mode: 'onBlur',
  });
  const { trigger, getValues } = formApi;

  const documentUploads = useEmployeeDocumentUploads(editEmployee);
  const hasUnsavedChanges = formApi.formState.isDirty || hasPendingDocumentChanges(documentUploads);
  const discardGuard = useDiscardGuard(hasUnsavedChanges, onClose);
  const { saving, save } = useEmployeeSave({ editEmployee, documentUploads, getValues, onDone: onSuccess ?? onClose });

  const requestClose = () => {
    if (saving) return;
    if (hasUnsavedChanges) discardGuard.ask();
    else onClose();
  };

  const validateStep = useCallback((s: number) => validateEmployeeStep(s, trigger), [trigger]);

  const next = async () => {
    const ok = await validateStep(step);
    if (!ok) return;
    setStep((s) => Math.min(s + 1, LAST_STEP));
  };
  const back = () => setStep(s => Math.max(s - 1, 0));
  const submit = async () => {
    const ok = await validateStep(step);
    if (ok) await save();
  };

  return (
    <FormProvider {...formApi}>
      <Dialog open onOpenChange={(isOpen) => !isOpen && requestClose()}>
      <DialogContent className="w-[calc(100%-1rem)] max-w-3xl max-h-[92dvh] overflow-hidden p-0 flex flex-col border border-border/80 rounded-3xl shadow-float bg-card" dir={dir}>
        <EmployeeModalHeader isEdit={isEdit} />
        <StepIndicator step={step} />
        <EmployeeStepContent step={step} editEmployee={editEmployee} documentUploads={documentUploads} />
        <EmployeeModalFooter
          step={step}
          saving={saving}
          isEdit={isEdit}
          isRTL={isRTL}
          onCancel={requestClose}
          onBack={back}
          onNext={next}
          onSave={submit}
        />
      </DialogContent>
      </Dialog>
      <DiscardChangesDialog
        open={discardGuard.open}
        dir={dir}
        saving={saving}
        onOpenChange={discardGuard.onOpenChange}
        onDiscard={discardGuard.discard}
      />
    </FormProvider>
  );
};

function EmployeeModalHeader({ isEdit }: Readonly<{ isEdit: boolean }>) {
  const { t } = useTranslation();
  return (
    <div className="px-4 py-4 pe-14 sm:px-6 sm:pe-14 shrink-0 bg-card">
      <DialogTitle className="text-lg font-bold text-foreground">
        {isEdit ? t('editEmployee') : t('addEmployee')}
      </DialogTitle>
      <DialogDescription className="sr-only">
        {isEdit ? t('editEmployeeFormDescription') : t('addEmployeeFormDescription')}
      </DialogDescription>
    </div>
  );
}

function EmployeeStepContent({ step, editEmployee, documentUploads }: Readonly<{
  step: number;
  editEmployee?: EmployeeData | null;
  documentUploads: DocumentUploads;
}>) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-[var(--ds-canvas)] px-3 py-4 sm:px-5">
      {step === 0 && <EmployeeBasicInfoStep />}
      {step === 1 && <EmployeeResidencyStep />}
      {step === 2 && (
        <EmployeeDocumentsStep
          employee={editEmployee}
          files={documentUploads.files}
          uploadState={documentUploads.uploadState}
          uploadedFilesCount={documentUploads.uploadedFilesCount}
          totalUploadSlots={documentUploads.totalUploadSlots}
          uploadProgressPercentage={documentUploads.uploadProgressPercentage}
          onSelectFile={documentUploads.selectFile}
          onRemoveFile={documentUploads.removeFile}
        />
      )}
    </div>
  );
}

type FooterProps = Readonly<{
  step: number;
  saving: boolean;
  isEdit: boolean;
  isRTL: boolean;
  onCancel: () => void;
  onBack: () => void;
  onNext: () => void;
  onSave: () => void;
}>;

function EmployeeModalFooter({ step, saving, isEdit, isRTL, onCancel, onBack, onNext, onSave }: FooterProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-t border-border shrink-0 bg-card sm:px-6">
      <BackButton step={step} saving={saving} isRTL={isRTL} onCancel={onCancel} onBack={onBack} />
      <NextButton step={step} saving={saving} isEdit={isEdit} isRTL={isRTL} onNext={onNext} onSave={onSave} />
    </div>
  );
}

function BackButton({ step, saving, isRTL, onCancel, onBack }: Readonly<{
  step: number;
  saving: boolean;
  isRTL: boolean;
  onCancel: () => void;
  onBack: () => void;
}>) {
  const { t } = useTranslation();
  const isFirst = step === 0;
  return (
    <Button
      variant="outline"
      onClick={isFirst ? onCancel : onBack}
      disabled={saving}
      className="min-h-11 gap-1.5 px-4 rounded-lg text-sm font-medium border-border/80 sm:min-h-9"
    >
      {isFirst ? t('cancel') : (
        <>
          {isRTL ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
          <span>{t('previous')}</span>
        </>
      )}
    </Button>
  );
}

function NextButton({ step, saving, isEdit, isRTL, onNext, onSave }: Readonly<{
  step: number;
  saving: boolean;
  isEdit: boolean;
  isRTL: boolean;
  onNext: () => void;
  onSave: () => void;
}>) {
  const isLast = step === LAST_STEP;
  const showNextStepIcon = !saving && !isLast;
  return (
    <Button
      onClick={isLast ? onSave : onNext}
      disabled={saving}
      className="min-h-11 gap-2 px-5 rounded-lg text-sm font-semibold shadow-xs sm:min-h-9"
    >
      {getFooterActionContent(step, saving, isEdit)}
      {showNextStepIcon && (isRTL ? <ChevronLeft size={15} /> : <ChevronRight size={15} />)}
    </Button>
  );
}

function DiscardChangesDialog({ open, dir, saving, onOpenChange, onDiscard }: Readonly<{
  open: boolean;
  dir: Dir;
  saving: boolean;
  onOpenChange: (open: boolean) => void;
  onDiscard: (event: MouseEvent) => void;
}>) {
  const { t } = useTranslation();
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent dir={dir} className="max-w-sm">
        <AlertDialogHeader>
          <AlertDialogTitle>{t('discardEmployeeChangesTitle')}</AlertDialogTitle>
          <AlertDialogDescription>{t('discardEmployeeChangesDescription')}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="gap-2">
          <AlertDialogCancel>{t('continueEditing')}</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            disabled={saving}
            onClick={onDiscard}
          >
            {t('discardChanges')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export default AddEmployeeModal;
