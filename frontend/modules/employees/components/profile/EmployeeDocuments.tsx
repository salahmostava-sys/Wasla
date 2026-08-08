import { Lock } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { differenceInDays, parseISO } from 'date-fns';
import { useToast } from '@shared/hooks/use-toast';
import { employeeService } from '@services/employeeService';
import { getErrorMessage } from '@services/serviceError';
import { logError } from '@shared/lib/logger';
import { employeeQueryKeys } from '@shared/lib/queryKeys/employees';
import type { Employee } from './employeeProfile.types';
import { ProfileInfoField, SecureDocThumb } from './EmployeeProfileComponents';

type EmployeeDocumentField = 'personal_photo_url' | 'id_photo_url' | 'iqama_photo_url' | 'license_photo_url';

const licenseStatusLabels: Record<string, string> = {
  has_license: 'لديه رخصة',
  no_license: 'ليس لديه رخصة',
  applied: 'تم التقديم',
};

function ExpiryDateField({ label, date }: Readonly<{ label: string; date: string | null | undefined }>) {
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
          <span className={`rounded-full border px-2 py-0.5 text-xs font-bold ${expired ? 'border-red-500/30 bg-red-500/15 text-red-800 dark:text-red-300' : 'border-amber-500/30 bg-amber-500/15 text-amber-900 dark:text-amber-200'}`}>
            {expired ? `منتهي منذ ${Math.abs(days)} يوم` : `متبقي ${days} يوم`}
          </span>
        )}
      </div>
    </div>
  );
}

export function EmployeeDocuments({ employee }: Readonly<{ employee: Employee }>) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const deleteDocument = async (field: EmployeeDocumentField) => {
    if (!confirm('هل أنت متأكد من رغبتك في حذف هذا المستند نهائياً؟')) return;
    try {
      await employeeService.deleteEmployeeDocument(employee.id, field);
      await queryClient.invalidateQueries({ queryKey: employeeQueryKeys.root });
      toast({ title: 'تم', description: 'تم حذف المستند بنجاح' });
    } catch (error) {
      logError('Failed to delete employee document', error);
      toast({ title: 'خطأ', description: getErrorMessage(error), variant: 'destructive' });
    }
  };

  return (
    <section className="rounded-2xl border border-border/50 bg-card p-4 shadow-sm sm:p-6" aria-labelledby="employee-documents-heading">
      <h3 id="employee-documents-heading" className="mb-5 font-semibold text-foreground">الوثائق والملفات</h3>
      {employee.license_status && (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <ProfileInfoField label="حالة الرخصة" value={licenseStatusLabels[employee.license_status] || employee.license_status} />
        </div>
      )}
      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
        <ExpiryDateField label="انتهاء الإقامة" date={employee.residency_expiry} />
        <ExpiryDateField label="انتهاء التأمين الصحي" date={employee.health_insurance_expiry} />
        <ExpiryDateField label="انتهاء رخصة القيادة" date={employee.license_expiry} />
      </div>
      <div className="mt-5 flex flex-wrap gap-4">
        <SecureDocThumb storagePath={employee.personal_photo_url} label="الصورة الشخصية" onDelete={employee.personal_photo_url ? () => { void deleteDocument('personal_photo_url'); } : undefined} />
        <SecureDocThumb storagePath={employee.id_photo_url} label="صورة الهوية" onDelete={employee.id_photo_url ? () => { void deleteDocument('id_photo_url'); } : undefined} />
        <SecureDocThumb storagePath={employee.iqama_photo_url} label="صورة الإقامة" onDelete={employee.iqama_photo_url ? () => { void deleteDocument('iqama_photo_url'); } : undefined} />
        <SecureDocThumb storagePath={employee.license_photo_url} label="صورة الرخصة" onDelete={employee.license_photo_url ? () => { void deleteDocument('license_photo_url'); } : undefined} />
      </div>
      <p className="mt-3 flex items-center gap-1 text-xs text-muted-foreground">
        <Lock size={12} aria-hidden /> الوثائق محمية بروابط مؤقتة (5 دقائق)
      </p>
    </section>
  );
}
