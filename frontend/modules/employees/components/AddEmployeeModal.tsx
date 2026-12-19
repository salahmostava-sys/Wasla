import { useState, useRef, useEffect, type MouseEvent } from 'react';
import { useBlocker } from 'react-router-dom';
import { Check } from 'lucide-react';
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
} from './add-modal/addEmployee.schema';
import {
  buildEmployeeDefaultValues,
  buildEmployeePayload,
  clearRemovedDocumentsOnEdit,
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
  onDone: () => void;
}>;

/** What a failed save must undo: the row it created and the files it uploaded. */
type SaveRollback = { createdEmployeeId: string | null; uploadedDocumentPaths: string[] };

function useEmployeeSave({ editEmployee, documentUploads, onDone }: SaveOptions) {
  const tl = useTl();
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const isEdit = Boolean(editEmployee);

  const persistEmployee = async (values: EmployeeFormValues, rollback: SaveRollback) => {
    const payload = buildEmployeePayload(values, editEmployee);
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

  // Receives the resolver's parsed output, so schema transforms (trimming, normalising) apply.
  const save = async (values: EmployeeFormValues) => {
    setSaving(true);
    const rollback: SaveRollback = { createdEmployeeId: null, uploadedDocumentPaths: [] };
    try {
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

  const documentUploads = useEmployeeDocumentUploads(editEmployee);
  const hasUnsavedChanges = formApi.formState.isDirty || hasPendingDocumentChanges(documentUploads);
  const discardGuard = useDiscardGuard(hasUnsavedChanges, onClose);
  const { saving, save } = useEmployeeSave({ editEmployee, documentUploads, onDone: onSuccess ?? onClose });

  const requestClose = () => {
    if (saving) return;
    if (hasUnsavedChanges) discardGuard.ask();
    else onClose();
  };

  const panel = useRef<HTMLDivElement>(null);
  // Mark the section at once: when the panel cannot scroll that far (short content, tall
  // screen) no scroll event follows to sync the indicator.
  const jumpTo = (index: number) => {
    const container = panel.current;
    const section = container?.children[index];
    if (!container || !section) return;
    setStep(index);
    container.scrollTop += section.getBoundingClientRect().top - container.getBoundingClientRect().top - 16;
  };

  const syncStep = () => {
    const container = panel.current;
    if (!container) return;
    const { scrollTop, scrollHeight, clientHeight } = container;
    if (scrollTop + clientHeight >= scrollHeight - 1) {
      setStep(LAST_STEP);
      return;
    }
    const threshold = container.getBoundingClientRect().top + 32;
    let active = 0;
    for (const [index, section] of Array.from(container.children).entries()) {
      if (section.getBoundingClientRect().top <= threshold) active = index;
    }
    setStep(active);
  };

  const submit = formApi.handleSubmit(save, () => {
    requestAnimationFrame(() => {
      const field = panel.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
      field?.focus();
    });
  });

  return (
    <FormProvider {...formApi}>
      <Dialog open onOpenChange={(isOpen) => !isOpen && requestClose()}>
      <DialogContent className="w-[calc(100%-1rem)] max-w-3xl max-h-[92dvh] overflow-hidden p-0 flex flex-col border border-border/80 rounded-3xl shadow-float bg-card" dir={dir}>
        <EmployeeModalHeader isEdit={isEdit} />
        <StepIndicator step={step} onJump={jumpTo} />
        <div
          ref={panel}
          onScroll={syncStep}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain space-y-5 bg-[var(--ds-canvas)] px-3 py-4 sm:px-5"
        >
          <EmployeeFormSections employee={editEmployee} documentUploads={documentUploads} />
        </div>
        <EmployeeModalFooter saving={saving} isEdit={isEdit} onCancel={requestClose} onSave={submit} />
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

/** The three sections, one wrapper each: jumpTo/syncStep address them as the panel's children. */
function EmployeeFormSections({ employee, documentUploads }: Readonly<{
  employee?: EmployeeData | null;
  documentUploads: DocumentUploads;
}>) {
  return (
    <>
      <div><EmployeeBasicInfoStep /></div>
      <div><EmployeeResidencyStep /></div>
      <div>
        <EmployeeDocumentsStep
          employee={employee}
          files={documentUploads.files}
          uploadState={documentUploads.uploadState}
          uploadedFilesCount={documentUploads.uploadedFilesCount}
          totalUploadSlots={documentUploads.totalUploadSlots}
          uploadProgressPercentage={documentUploads.uploadProgressPercentage}
          onSelectFile={documentUploads.selectFile}
          onRemoveFile={documentUploads.removeFile}
        />
      </div>
    </>
  );
}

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

type FooterProps = Readonly<{
  saving: boolean;
  isEdit: boolean;
  onCancel: () => void;
  onSave: () => void;
}>;

/** One scrolling form: save stays reachable from any section; the step indicator navigates. */
function EmployeeModalFooter({ saving, isEdit, onCancel, onSave }: FooterProps) {
  const { t } = useTranslation();
  const tl = useTl();
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-t border-border shrink-0 bg-card sm:px-6">
      <Button
        variant="outline"
        onClick={onCancel}
        disabled={saving}
        className="min-h-11 px-4 rounded-lg text-sm font-medium border-border/80 sm:min-h-9"
      >
        {t('cancel')}
      </Button>
      <Button
        onClick={onSave}
        disabled={saving}
        className="min-h-11 gap-2 px-5 rounded-lg text-sm font-semibold shadow-xs sm:min-h-9"
      >
        {saving ? tl('جاري الحفظ…') : (
          <>
            <Check size={15} />
            {isEdit ? tl('حفظ التعديلات') : tl('حفظ المندوب')}
          </>
        )}
      </Button>
    </div>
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
