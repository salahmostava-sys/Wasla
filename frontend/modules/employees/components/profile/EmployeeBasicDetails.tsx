import { useTranslation } from 'react-i18next';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { useToast } from '@shared/hooks/use-toast';
import { employeeService } from '@services/employeeService';
import { getErrorMessage } from '@services/serviceError';
import { employeeQueryKeys } from '@shared/lib/queryKeys/employees';
import type { Employee } from './employeeProfile.types';
import { employeeCitySummary } from '@modules/employees/lib/employeeUtils';
import { NATIONALITIES, statusLabels } from './employeeProfile.utils';
import { ProfileInfoField } from './EmployeeProfileComponents';
import { normalizeEmployeeBankAccount, normalizeEmployeeEmail } from '@shared/lib/employeeContactFormatting';
import { tl, useTl } from '@app/i18n/literals';

const sponsorshipLabels: Record<string, string> = {
  get sponsored() { return tl('على الكفالة'); },
  get not_sponsored() { return tl('ليس على الكفالة'); },
  get absconded() { return tl('هروب'); },
  get terminated() { return tl('انتهاء الخدمة'); },
};

const languageLabels: Record<string, string> = { ar: 'العربية', en: 'English' };

export function EmployeeBasicDetails({ employee }: Readonly<{ employee: Employee }>) {
  const tl = useTl();
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [editingNationality, setEditingNationality] = useState(false);
  const [nationalityValue, setNationalityValue] = useState(employee.nationality ?? '');
  const [savingNationality, setSavingNationality] = useState(false);

  const cancelNationalityEdit = () => {
    if (savingNationality) return;
    setEditingNationality(false);
    setNationalityValue(employee.nationality ?? '');
  };

  const saveNationality = async (nationality: string) => {
    setSavingNationality(true);
    try {
      await employeeService.updateEmployee(employee.id, { nationality });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: employeeQueryKeys.root }),
        queryClient.invalidateQueries({ queryKey: ['employee-profile'] }),
      ]);
      toast({ title: tl('تم الحفظ'), description: tl('تم تحديث الجنسية بنجاح') });
      setEditingNationality(false);
    } catch (error) {
      toast({
        title: tl('خطأ'),
        description: getErrorMessage(error, tl('فشل تحديث الجنسية')),
        variant: 'destructive',
      });
    } finally {
      setSavingNationality(false);
    }
  };

  return (
    <section className="rounded-2xl border border-border/60 bg-card p-4 shadow-xs sm:p-6" aria-labelledby="employee-basic-heading">
      <h3 id="employee-basic-heading" className="mb-5 text-lg font-bold text-foreground">{tl('البيانات الأساسية')}</h3>
      <div className="grid grid-cols-1 gap-3 text-start sm:grid-cols-2 lg:grid-cols-3">
        <ProfileInfoField label={tl('الاسم الكامل')} value={employee.name} />
        {employee.phone && <ProfileInfoField label={tl('رقم الهاتف')} value={employee.phone} dir="ltr" />}
        {employee.national_id && <ProfileInfoField label={tl('رقم الهوية')} value={employee.national_id} dir="ltr" />}

        <div className="flex flex-col justify-center rounded-xl border border-border/40 bg-muted/20 p-3.5 text-start transition-colors hover:border-border/80">
          <p className="mb-1 text-xs font-semibold text-muted-foreground">{tl('الجنسية')}</p>
          {editingNationality ? (
            <div className="flex items-center gap-2">
              <Select
                value={nationalityValue}
                onValueChange={setNationalityValue}
                disabled={savingNationality}
                open
                onOpenChange={(open) => { if (!open) cancelNationalityEdit(); }}
              >
                <SelectTrigger aria-label={tl('الجنسية')} className="w-full max-w-52">
                  <SelectValue placeholder={tl('اختر الجنسية')} />
                </SelectTrigger>
                <SelectContent>
                  {NATIONALITIES.map((nationality) => (
                    <SelectItem key={nationality} value={nationality} onSelect={() => { void saveNationality(nationality); }}>
                      {nationality}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {savingNationality && <Loader2 size={14} className="animate-spin text-primary" aria-label={tl('جارٍ الحفظ')} />}
            </div>
          ) : (
            <Button
              variant="ghost"
              type="button"
              onClick={() => setEditingNationality(true)}
              className="justify-start px-0 text-start text-sm font-bold text-foreground hover:text-primary"
            >
              {employee.nationality || tl('اضغط لاختيار الجنسية')}
            </Button>
          )}
        </div>

        {employee.bank_account_number && <ProfileInfoField label={tl('رقم الحساب البنكي')} value={normalizeEmployeeBankAccount(employee.bank_account_number)} dir="ltr" />}
        {employee.email && <ProfileInfoField label={tl('البريد الإلكتروني')} value={<a href={`mailto:${normalizeEmployeeEmail(employee.email)}`} className="break-all text-primary hover:underline">{normalizeEmployeeEmail(employee.email)}</a>} dir="ltr" />}
        {(employee.birth_date || employee.dob) && <ProfileInfoField label={tl('تاريخ الميلاد')} value={(employee.birth_date || employee.dob) ?? ''} dir="ltr" />}
        {(employee.city || employee.cities?.length) && <ProfileInfoField label={tl('المدن')} value={employeeCitySummary(employee)} />}
        {employee.job_title && <ProfileInfoField label={tl('المسمى الوظيفي')} value={employee.job_title} />}
        {employee.join_date && <ProfileInfoField label={tl('تاريخ الانضمام')} value={employee.join_date} dir="ltr" />}
        {employee.probation_end_date && <ProfileInfoField label={employee.sponsorship_status === 'absconded' ? t('profileReportDate') : tl('انتهاء فترة التجربة')} value={employee.probation_end_date} dir="ltr" />}
        {employee.commercial_record && <ProfileInfoField label={tl('السجل التجاري')} value={employee.commercial_record} dir="ltr" />}
        {employee.sponsorship_status && <ProfileInfoField label={tl('حالة الكفالة')} value={sponsorshipLabels[employee.sponsorship_status] || employee.sponsorship_status} />}
        {employee.preferred_language && <ProfileInfoField label={tl('لغة كشف الراتب')} value={languageLabels[employee.preferred_language] || employee.preferred_language} />}
        <ProfileInfoField label={tl('الحالة')} value={statusLabels[employee.status] || employee.status} />
      </div>
    </section>
  );
}
