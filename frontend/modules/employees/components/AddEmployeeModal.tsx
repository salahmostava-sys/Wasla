import { useState, useCallback, useEffect } from 'react';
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

const AddEmployeeModal = ({ onClose, onSuccess, editEmployee }: Readonly<Props>) => {
  const tl = useTl();
  const isEdit = !!editEmployee;
  const [step, setStep] = useState(0);
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const [discardDialogOpen, setDiscardDialogOpen] = useState(false);
  const { t } = useTranslation();
  const { isRTL } = useLanguage();

  const formApi = useForm<EmployeeFormInput, unknown, EmployeeFormValues>({
    resolver: zodResolver(employeeFormSchema),
    defaultValues: buildEmployeeDefaultValues(editEmployee),
    mode: 'onBlur',
  });

  const { trigger, getValues } = formApi;

  const documentUploads = useEmployeeDocumentUploads(editEmployee);
  const hasDocumentChanges = Object.values(documentUploads.files).some(Boolean)
    || documentUploads.removedDocuments.length > 0;
  const hasUnsavedChanges = formApi.formState.isDirty || hasDocumentChanges;
  const navigationBlocker = useBlocker(hasUnsavedChanges);

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedChanges]);

  const requestClose = () => {
    if (saving) return;
    if (formApi.formState.isDirty || hasDocumentChanges) {
      setDiscardDialogOpen(true);
      return;
    }
    onClose();
  };

  const validateStep = useCallback((s: number) => validateEmployeeStep(s, trigger), [trigger]);

  const next = async () => {
    const ok = await validateStep(step);
    if (!ok) return;
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  };
  const back = () => setStep(s => Math.max(s - 1, 0));

  const save = async () => {
    const ok = await validateStep(step);
    if (!ok) return;
    setSaving(true);
    let createdEmployeeId: string | null = null;
    let uploadedDocumentPaths: string[] = [];
    try {
      const v = getValues();
      // Validated by `validateStep` before submit, so this is the schema's output shape.
      const payload = buildEmployeePayload(v as EmployeeFormValues, editEmployee);
      const empId = await upsertEmployeeAndAudit(payload, isEdit, editEmployee?.id);
      if (!isEdit) createdEmployeeId = empId;
      uploadedDocumentPaths = await uploadNewEmployeeDocuments(
        empId,
        documentUploads.files,
        documentUploads.setUploadState,
      );

      await clearRemovedDocumentsOnEdit(empId, documentUploads.removedDocuments, isEdit);

      toast({
        title: isEdit ? tl('تم تحديث بيانات المندوب') : tl('تم إضافة المندوب بنجاح'),
        description: v.name,
      });

      if (onSuccess) onSuccess();
      else onClose();
    } catch (err: unknown) {
      logError('[AddEmployeeModal] save failed', err);
      const rollbackFatal = await rollbackNewEmployeeAfterSaveFailure(createdEmployeeId, uploadedDocumentPaths, toast);
      if (rollbackFatal) return;
      toast({ title: tl('خطأ في الحفظ'), description: getErrorMessage(err), variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };
  const footerActionContent = getFooterActionContent(step, saving, isEdit);
  const showNextStepIcon = !saving && step !== STEPS.length - 1;

  return (
    <FormProvider {...formApi}>
      <Dialog open onOpenChange={(isOpen) => !isOpen && requestClose()}>
      <DialogContent className="w-[calc(100%-1rem)] max-w-2xl max-h-[92vh] overflow-hidden p-0 flex flex-col border border-border/80 rounded-2xl shadow-2xl bg-card" dir={isRTL ? 'rtl' : 'ltr'}>
        {/* Header */}
        <div className="px-6 py-4 pe-14 border-b border-border/70 shrink-0 bg-muted/15">
          <DialogTitle className="text-lg font-bold text-foreground">
            {isEdit ? t('editEmployee') : t('addEmployee')}
          </DialogTitle>
          <DialogDescription className="sr-only">
            {isEdit ? t('editEmployeeFormDescription') : t('addEmployeeFormDescription')}
          </DialogDescription>
        </div>

        {/* Steps indicator */}
        <StepIndicator step={step} />

        {/* Content */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {/* Step 0 */}
          {step === 0 && <EmployeeBasicInfoStep />}

          {/* Step 1 */}
          {step === 1 && <EmployeeResidencyStep />}

          {/* Step 2 */}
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

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-3.5 border-t border-border/70 shrink-0 bg-muted/15">
          <Button
            variant="outline"
            onClick={step === 0 ? requestClose : back}
            disabled={saving}
            className="min-h-11 gap-1.5 px-4 rounded-xl text-xs font-medium border-border/80 sm:min-h-9"
          >
            {step === 0 ? (
              t('cancel')
            ) : (
              <>
                {isRTL ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
                <span>{t('previous')}</span>
              </>
            )}
          </Button>
          <Button
            onClick={step === STEPS.length - 1 ? save : next}
            disabled={saving}
            className="min-h-11 gap-2 px-5 rounded-xl text-xs font-semibold shadow-xs sm:min-h-9"
          >
            {footerActionContent}
            {showNextStepIcon && (isRTL ? <ChevronLeft size={15} /> : <ChevronRight size={15} />)}
          </Button>
        </div>
      </DialogContent>
      </Dialog>
      <AlertDialog open={discardDialogOpen || navigationBlocker.state === 'blocked'} onOpenChange={(isOpen) => {
        setDiscardDialogOpen(isOpen);
        if (!isOpen && navigationBlocker.state === 'blocked') navigationBlocker.reset();
      }}>
        <AlertDialogContent dir={isRTL ? 'rtl' : 'ltr'} className="max-w-sm">
          <AlertDialogHeader>
            <AlertDialogTitle>{t('discardEmployeeChangesTitle')}</AlertDialogTitle>
            <AlertDialogDescription>{t('discardEmployeeChangesDescription')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2">
            <AlertDialogCancel>{t('continueEditing')}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={saving}
              onClick={(event) => {
                if (navigationBlocker.state === 'blocked') {
                  event.preventDefault();
                  navigationBlocker.proceed();
                } else onClose();
              }}
            >
              {t('discardChanges')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </FormProvider>
  );
};

export default AddEmployeeModal;
