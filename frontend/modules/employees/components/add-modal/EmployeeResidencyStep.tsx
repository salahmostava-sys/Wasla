import { Circle, CircleCheck } from 'lucide-react';
import { useFormContext, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Input } from '@shared/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { normalizeArabicDigits } from '@shared/lib/formatters';
import { logError } from '@shared/lib/logger';
import type { EmployeeFormValues } from './addEmployee.schema';
import { getResidencyStatus } from './addEmployee.utils';
import { F, SectionTitle, employeeFieldAccessibility } from './AddEmployeeComponents';

export function EmployeeResidencyStep() {
  const { t } = useTranslation();
  const { control, setValue, formState } = useFormContext<EmployeeFormValues>();
  const form = useWatch({ control });
  const residencyStatus = getResidencyStatus(form.residency_expiry ?? '', (error) => {
    logError('[EmployeeResidencyStep] could not parse residency_expiry', error, { level: 'warn' });
  });

  return (
    <section className="ds-section !shadow-none grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 sm:p-5" aria-labelledby="employee-residency-step-heading">
      <div id="employee-residency-step-heading" className="sm:col-span-2">
        <SectionTitle id="employee-residency-step-heading" title={t('residencyAndDocuments')} />
      </div>
      <div>
        <F
          label={t('residencyExpiryDate')}
          htmlFor="employee-residency-expiry"
          required
          error={formState.errors.residency_expiry?.message}
        >
          <Input
            {...employeeFieldAccessibility('employee-residency-expiry', t('residencyExpiryDate'), formState.errors.residency_expiry?.message)}
            id="employee-residency-expiry"
            type="date"
            value={form.residency_expiry ?? ''}
            onChange={(event) => setValue(
              'residency_expiry',
              normalizeArabicDigits(event.target.value),
              { shouldDirty: true },
            )}
            className="h-10 rounded-xl border-border/80 focus-visible:ring-2 focus-visible:ring-primary/20 focus-visible:border-primary"
          />
        </F>
        {residencyStatus && (
          <div
            className={`mt-2.5 flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold border ${
              residencyStatus.valid
                ? 'bg-success/10 text-success border-success/20'
                : 'bg-destructive/10 text-destructive border-destructive/20'
            }`}
            role="status"
          >
            {residencyStatus.valid
              ? <CircleCheck size={16} className="text-success shrink-0" aria-hidden />
              : <Circle size={16} className="fill-destructive text-destructive shrink-0" aria-hidden />}
            <span>
              {residencyStatus.valid
                ? t('residencyStatusValid', { days: residencyStatus.days })
                : t('residencyStatusExpired', { days: Math.abs(residencyStatus.days) })}
            </span>
          </div>
        )}
      </div>
      <F label={t('healthInsuranceExpiryDate')} htmlFor="employee-health-insurance-expiry">
        <Input
          {...employeeFieldAccessibility('employee-health-insurance-expiry', t('healthInsuranceExpiryDate'))}
          id="employee-health-insurance-expiry"
          type="date"
          value={form.health_insurance_expiry ?? ''}
          onChange={(event) => setValue(
            'health_insurance_expiry',
            normalizeArabicDigits(event.target.value),
            { shouldDirty: true },
          )}
          className="h-10 rounded-xl border-border/80 focus-visible:ring-2 focus-visible:ring-primary/20 focus-visible:border-primary"
        />
      </F>
      <F label={t('licenseStatusField')}>
        <Select
          value={form.license_status}
          onValueChange={(value) => setValue(
            'license_status',
            value as EmployeeFormValues['license_status'],
            { shouldDirty: true },
          )}
        >
          <SelectTrigger className="h-10 rounded-xl border-border/80" aria-label={t('licenseStatusField')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="has_license">{t('hasLicense')}</SelectItem>
            <SelectItem value="no_license">{t('noLicense')}</SelectItem>
            <SelectItem value="applied">{t('licenseApplied')}</SelectItem>
          </SelectContent>
        </Select>
      </F>
      <F label={t('sponsorshipStatusField')}>
        <Select
          value={form.sponsorship_status}
          onValueChange={(value) => setValue(
            'sponsorship_status',
            value as EmployeeFormValues['sponsorship_status'],
            { shouldDirty: true },
          )}
        >
          <SelectTrigger className="h-10 rounded-xl border-border/80" aria-label={t('sponsorshipStatusField')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="sponsored">{t('sponsored')}</SelectItem>
            <SelectItem value="not_sponsored">{t('notSponsored')}</SelectItem>
            <SelectItem value="absconded">{t('absconded')}</SelectItem>
            <SelectItem value="terminated">{t('terminated')}</SelectItem>
          </SelectContent>
        </Select>
      </F>
    </section>
  );
}
