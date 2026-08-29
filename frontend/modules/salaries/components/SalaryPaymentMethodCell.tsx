import { Banknote, Landmark, Loader2 } from 'lucide-react';
import type {
  SalaryPaymentEligibility,
  SalaryPaymentMethod,
} from '@modules/salaries/lib/salaryPaymentEligibility';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from '@shared/components/ui/select';

const eligibilityHint = (
  eligibility: SalaryPaymentEligibility | undefined,
  isRTL: boolean,
): string => {
  if (!eligibility || eligibility.reason === 'unknown') {
    return isRTL ? 'حالة الإقامة غير متاحة' : 'Residency status unavailable';
  }
  if (eligibility.reason === 'cash_only') {
    return isRTL
      ? 'الإقامة منتهية منذ شهرين تقويميين أو أكثر — الصرف كاش فقط'
      : 'Residency expired two or more calendar months ago — cash only';
  }
  if (eligibility.reason === 'grace_period') {
    return isRTL
      ? 'الإقامة منتهية منذ أقل من شهرين — البنك متاح'
      : 'Residency expired less than two months ago — bank is allowed';
  }
  return isRTL ? 'الإقامة سارية — البنك متاح' : 'Residency valid — bank is allowed';
};

export function SalaryPaymentMethodCell({
  method,
  eligibility,
  saving,
  isRTL,
  onChange,
}: Readonly<{
  method: SalaryPaymentMethod;
  eligibility?: SalaryPaymentEligibility;
  saving: boolean;
  isRTL: boolean;
  onChange: (method: SalaryPaymentMethod) => void;
}>) {
  const hint = eligibilityHint(eligibility, isRTL);
  const isBank = method === 'bank';
  const Icon = isBank ? Landmark : Banknote;
  const label = isBank ? (isRTL ? 'بنك' : 'Bank') : (isRTL ? 'كاش' : 'Cash');

  const surfaceClass = isBank ? 'border-info/30 bg-info/10' : 'border-warning/30 bg-warning/10';

  return (
    <div className="relative mx-auto h-8 w-[104px]" title={hint}>
      <Select value={method} onValueChange={(value) => onChange(value as SalaryPaymentMethod)} disabled={saving}>
        <SelectTrigger
          className={`salary-table-select h-8 w-[104px] shrink-0 justify-center gap-1.5 px-7 text-xs font-semibold ${surfaceClass}`}
          dir={isRTL ? 'rtl' : 'ltr'}
          aria-label={`${isRTL ? 'طريقة الصرف' : 'Payment method'}: ${label}. ${hint}`}
        />
        <SelectContent dir={isRTL ? 'rtl' : 'ltr'}>
          <SelectItem value="cash"><span className="inline-flex items-center gap-1.5"><Banknote size={12} aria-hidden />{isRTL ? 'كاش' : 'Cash'}</span></SelectItem>
          <SelectItem value="bank" disabled={eligibility?.bankAllowed === false}><span className="inline-flex items-center gap-1.5"><Landmark size={12} aria-hidden />{isRTL ? 'بنك' : 'Bank'}</span></SelectItem>
        </SelectContent>
      </Select>
      {saving ? (
        <span className={`pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-lg ${surfaceClass}`}>
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
        </span>
      ) : (
        <Icon className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2" aria-hidden />
      )}
    </div>
  );
}
