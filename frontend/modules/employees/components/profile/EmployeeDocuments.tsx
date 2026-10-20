import { Lock } from 'lucide-react';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { differenceInDays, parseISO } from 'date-fns';
import { useTranslation } from 'react-i18next';
import { useLanguage } from '@app/providers/LanguageContext';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@shared/components/ui/alert-dialog';
import { Button } from '@shared/components/ui/button';
import { useToast } from '@shared/hooks/use-toast';
import { employeeService } from '@services/employeeService';
import { getErrorMessage } from '@services/serviceError';
import { logError } from '@shared/lib/logger';
import { employeeQueryKeys } from '@shared/lib/queryKeys/employees';
import type { Employee } from './employeeProfile.types';
import { ProfileInfoField, SecureDocThumb } from './EmployeeProfileComponents';
import { tl, useTl } from '@app/i18n/literals';

type EmployeeDocumentField = 'personal_photo_url' | 'id_photo_url' | 'iqama_photo_url' | 'license_photo_url';

const licenseStatusLabels: Record<string, string> = {
  get has_license() { return tl('لديه رخصة'); },
  get no_license() { return tl('ليس لديه رخصة'); },
  get applied() { return tl('تم التقديم'); },
};

type DocumentDeleteDialogProps = Readonly<{
  deletingField: EmployeeDocumentField | null;
  deleting: boolean;
  isRTL: boolean;
  onClose: () => void;
  onDelete: (field: EmployeeDocumentField) => Promise<void>;
}>;

function DocumentDeleteDialog({ deletingField, deleting, isRTL, onClose, onDelete }: DocumentDeleteDialogProps) {
  const { t } = useTranslation();

  return (
    <AlertDialog open={Boolean(deletingField)} onOpenChange={(open) => { if (!open && !deleting) onClose(); }}>
      <AlertDialogContent dir={isRTL ? 'rtl' : 'ltr'} className="max-w-sm" role="alertdialog">
        <AlertDialogHeader>
          <AlertDialogTitle>{t('deleteDocumentTitle')}</AlertDialogTitle>
          <AlertDialogDescription>{t('deleteDocumentDescription')}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="gap-2">
          <AlertDialogCancel disabled={deleting}>{t('cancel')}</AlertDialogCancel>
          <Button
            type="button"
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            disabled={deleting}
            onClick={() => { if (deletingField) void onDelete(deletingField); }}
          >
            {deleting ? t('deleting') : t('deleteDocument')}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function ExpiryDateField({ label, date }: Readonly<{ label: string; date: string | null | undefined }>) {
  const tl = useTl();
  if (!date) return null;
  const days = differenceInDays(parseISO(date), new Date());
  const urgent = days < 60;
  const expired = days < 0;
  return (
    <div className="flex flex-col justify-center rounded-xl border border-border/40 bg-muted/20 p-3.5 text-start">
      <p className="mb-1 text-xs font-semibold text-muted-foreground">{label}</p>
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded border border-border/60 bg-muted/60 px-2 py-0.5 font-mono text-sm font-bold text-foreground" dir="ltr">{date}</span>
        {urgent && (
          <span className={`rounded-full border px-2 py-0.5 text-xs font-bold ${expired ? 'border-destructive/30 bg-destructive/15 text-destructive' : 'border-warning/30 bg-warning/15 text-warning'}`}>
            {expired ? tl('منتهي منذ {{days}} يوم', { days: Math.abs(days) }) : tl('متبقي {{days}} يوم', { days })}
          </span>
        )}
      </div>
    </div>
  );
}

export function EmployeeDocuments({ employee }: Readonly<{ employee: Employee }>) {
  const tl = useTl();
  const { t } = useTranslation();
  const { isRTL } = useLanguage();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [deletingField, setDeletingField] = useState<EmployeeDocumentField | null>(null);
  const [deleting, setDeleting] = useState(false);

  const deleteDocument = async (field: EmployeeDocumentField) => {
    setDeleting(true);
    try {
      await employeeService.deleteEmployeeDocument(employee.id, field);
      await queryClient.invalidateQueries({ queryKey: employeeQueryKeys.root });
      toast({ title: t('completed'), description: t('employeeDocumentDeleted') });
    } catch (error) {
      logError('Failed to delete employee document', error);
      toast({ title: t('error'), description: getErrorMessage(error), variant: 'destructive' });
    } finally {
      setDeleting(false);
      setDeletingField(null);
    }
  };

  return (
    <section className="rounded-2xl border border-border/50 bg-card p-4 shadow-sm sm:p-6" aria-labelledby="employee-documents-heading">
      <h3 id="employee-documents-heading" className="mb-5 font-semibold text-foreground">{tl('الوثائق والملفات')}</h3>
      {employee.license_status && (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <ProfileInfoField label={tl('حالة الرخصة')} value={licenseStatusLabels[employee.license_status] || employee.license_status} />
        </div>
      )}
      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
        <ExpiryDateField label={tl('انتهاء الإقامة')} date={employee.residency_expiry} />
        <ExpiryDateField label={tl('انتهاء التأمين الصحي')} date={employee.health_insurance_expiry} />
        <ExpiryDateField label={tl('انتهاء رخصة القيادة')} date={employee.license_expiry} />
      </div>
      <div className="mt-5 flex flex-wrap gap-4">
        <SecureDocThumb storagePath={employee.personal_photo_url} label={t('employeeDocumentPersonalPhoto')} onDelete={employee.personal_photo_url ? () => setDeletingField('personal_photo_url') : undefined} />
        <SecureDocThumb storagePath={employee.id_photo_url} label={t('employeeDocumentIdentity')} onDelete={employee.id_photo_url ? () => setDeletingField('id_photo_url') : undefined} />
        <SecureDocThumb storagePath={employee.iqama_photo_url} label={t('employeeDocumentResidency')} onDelete={employee.iqama_photo_url ? () => setDeletingField('iqama_photo_url') : undefined} />
        <SecureDocThumb storagePath={employee.license_photo_url} label={t('employeeDocumentLicense')} onDelete={employee.license_photo_url ? () => setDeletingField('license_photo_url') : undefined} />
      </div>
      <p className="mt-3 flex items-center gap-1 text-xs text-muted-foreground">
        <Lock size={12} aria-hidden />{' '}{tl('الوثائق محمية بروابط مؤقتة (5 دقائق)')}
      </p>
      <DocumentDeleteDialog
        deletingField={deletingField}
        deleting={deleting}
        isRTL={isRTL}
        onClose={() => setDeletingField(null)}
        onDelete={deleteDocument}
      />
    </section>
  );
}
