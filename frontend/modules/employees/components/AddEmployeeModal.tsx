import { useState, useCallback } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@shared/components/ui/dialog';
import { useToast } from '@shared/hooks/use-toast';
import { FormProvider, useForm } from 'react-hook-form';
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

const AddEmployeeModal = ({ onClose, onSuccess, editEmployee }: Readonly<Props>) => {
  const isEdit = !!editEmployee;
  const [step, setStep] = useState(0);
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const { isRTL } = useLanguage();

  const formApi = useForm<EmployeeFormValues>({
    resolver: zodResolver(employeeFormSchema),
    defaultValues: buildEmployeeDefaultValues(editEmployee),
    mode: 'onBlur',
  });

  const { trigger, getValues } = formApi;

  const documentUploads = useEmployeeDocumentUploads(editEmployee);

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
      const payload = buildEmployeePayload(v, editEmployee);
      const empId = await upsertEmployeeAndAudit(payload, isEdit, editEmployee?.id);
      if (!isEdit) createdEmployeeId = empId;
      uploadedDocumentPaths = await uploadNewEmployeeDocuments(
        empId,
        documentUploads.files,
        documentUploads.setUploadState,
      );

      await clearRemovedDocumentsOnEdit(empId, documentUploads.removedDocuments, isEdit);

      toast({
        title: isEdit ? 'تم تحديث بيانات المندوب' : 'تم إضافة المندوب بنجاح',
        description: v.name,
      });

      if (onSuccess) onSuccess();
      else onClose();
    } catch (err: unknown) {
      logError('[AddEmployeeModal] save failed', err);
      const rollbackFatal = await rollbackNewEmployeeAfterSaveFailure(createdEmployeeId, uploadedDocumentPaths, toast);
      if (rollbackFatal) return;
      toast({ title: 'خطأ في الحفظ', description: getErrorMessage(err), variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };
  const footerActionContent = getFooterActionContent(step, saving, isEdit);
  const showNextStepIcon = !saving && step !== STEPS.length - 1;

  return (
    <FormProvider {...formApi}>
      <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent className="w-[calc(100%-1rem)] max-w-2xl max-h-[92vh] overflow-hidden p-0 flex flex-col border border-border/80 rounded-2xl shadow-2xl bg-card" dir={isRTL ? 'rtl' : 'ltr'}>
        {/* Header */}
        <div className="px-6 py-4 pe-14 border-b border-border/70 shrink-0 bg-muted/15">
          <DialogTitle className="text-lg font-bold text-foreground">
            {isEdit ? 'تعديل بيانات المندوب' : 'إضافة مندوب جديد'}
          </DialogTitle>
          <DialogDescription className="sr-only">
            {isEdit ? 'تحديث بيانات المندوب عبر خطوات النموذج' : 'إضافة مندوب جديد عبر خطوات النموذج'}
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
            onClick={step === 0 ? onClose : back}
            disabled={saving}
            className="gap-1.5 h-9 px-4 rounded-xl text-xs font-medium border-border/80"
          >
            {step === 0 ? (
              'إلغاء'
            ) : (
              <>
                {isRTL ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
                <span>السابق</span>
              </>
            )}
          </Button>
          <Button
            onClick={step === STEPS.length - 1 ? save : next}
            disabled={saving}
            className="gap-2 h-9 px-5 rounded-xl text-xs font-semibold shadow-xs"
          >
            {footerActionContent}
            {showNextStepIcon && (isRTL ? <ChevronLeft size={15} /> : <ChevronRight size={15} />)}
          </Button>
        </div>
      </DialogContent>
      </Dialog>
    </FormProvider>
  );
};

export default AddEmployeeModal;
