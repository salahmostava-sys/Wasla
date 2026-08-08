import { Circle, CircleCheck } from 'lucide-react';
import { useFormContext, useWatch } from 'react-hook-form';
import { Input } from '@shared/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { normalizeArabicDigits } from '@shared/lib/formatters';
import { logError } from '@shared/lib/logger';
import type { EmployeeFormValues } from './addEmployee.schema';
import { getResidencyStatus } from './addEmployee.utils';
import { F, SectionTitle } from './AddEmployeeComponents';

export function EmployeeResidencyStep() {
  const { control, setValue, formState } = useFormContext<EmployeeFormValues>();
  const form = useWatch({ control });
  const residencyStatus = getResidencyStatus(form.residency_expiry ?? '', (error) => {
    logError('[EmployeeResidencyStep] could not parse residency_expiry', error, { level: 'warn' });
  });

  return (
    <section className="grid grid-cols-1 gap-5 sm:grid-cols-2" aria-labelledby="employee-residency-step-heading">
      <div id="employee-residency-step-heading" className="sm:col-span-2">
        <SectionTitle title="── الإقامة والوثائق ──" />
      </div>
      <div>
        <F
          label="تاريخ انتهاء الإقامة"
          htmlFor="employee-residency-expiry"
          required
          error={formState.errors.residency_expiry?.message}
        >
          <Input
            id="employee-residency-expiry"
            type="date"
            value={form.residency_expiry ?? ''}
            onChange={(event) => setValue(
              'residency_expiry',
              normalizeArabicDigits(event.target.value),
              { shouldDirty: true },
            )}
          />
        </F>
        {residencyStatus && (
          <div
            className={`mt-2 flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium ${
              residencyStatus.valid ? 'bg-success/10 text-success' : 'bg-destructive/10 text-destructive'
            }`}
            role="status"
          >
            {residencyStatus.valid
              ? <CircleCheck size={15} className="text-success" aria-hidden />
              : <Circle size={15} className="fill-destructive text-destructive" aria-hidden />}
            <span>
              حالة الإقامة: {residencyStatus.valid ? 'صالحة' : 'منتهية'} —
              {residencyStatus.valid
                ? ` متبقي ${residencyStatus.days} يوم`
                : ` منذ ${Math.abs(residencyStatus.days)} يوم`}
            </span>
          </div>
        )}
      </div>
      <F label="تاريخ انتهاء التأمين الصحي" htmlFor="employee-health-insurance-expiry">
        <Input
          id="employee-health-insurance-expiry"
          type="date"
          value={form.health_insurance_expiry ?? ''}
          onChange={(event) => setValue(
            'health_insurance_expiry',
            normalizeArabicDigits(event.target.value),
            { shouldDirty: true },
          )}
        />
      </F>
      <F label="حالة الرخصة">
        <Select
          value={form.license_status}
          onValueChange={(value) => setValue(
            'license_status',
            value as EmployeeFormValues['license_status'],
            { shouldDirty: true },
          )}
        >
          <SelectTrigger aria-label="حالة الرخصة"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="has_license">لديه رخصة</SelectItem>
            <SelectItem value="no_license">ليس لديه رخصة</SelectItem>
            <SelectItem value="applied">تم التقديم عليها</SelectItem>
          </SelectContent>
        </Select>
      </F>
      <F label="حالة الكفالة">
        <Select
          value={form.sponsorship_status}
          onValueChange={(value) => setValue(
            'sponsorship_status',
            value as EmployeeFormValues['sponsorship_status'],
            { shouldDirty: true },
          )}
        >
          <SelectTrigger aria-label="حالة الكفالة"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="sponsored">على الكفالة</SelectItem>
            <SelectItem value="not_sponsored">ليس على الكفالة</SelectItem>
            <SelectItem value="absconded">هروب</SelectItem>
            <SelectItem value="terminated">انتهاء الخدمة</SelectItem>
          </SelectContent>
        </Select>
      </F>
    </section>
  );
}
