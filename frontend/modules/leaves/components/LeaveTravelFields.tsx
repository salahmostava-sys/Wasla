import { useTranslation } from 'react-i18next';
import { Plane, TriangleAlert } from 'lucide-react';
import { Checkbox } from '@shared/components/ui/checkbox';
import { Input } from '@shared/components/ui/input';
import { Label } from '@shared/components/ui/label';
import { DateField } from '@shared/components/ui/date-field';
import { expectedReturnDate } from '@shared/lib/leaveAbsence';

export type LeaveTravelValue = {
  isTravel: boolean;
  visaNo: string;
  visaExpiry: string;
};

/**
 * «مسافر خارج المملكة (خروج وعودة)» ورقم التأشيرة وتاريخ انتهائها — في طلب
 * الإجازة وفي «تفاصيل السفر» لطلب معتمد. التأشيرة التي تنتهي قبل العودة المتوقعة
 * تحذير لا منع: قد تُمدَّد، والقرار للمشرف.
 */
export function LeaveTravelFields({
  value,
  onChange,
  endDate,
  idPrefix,
}: Readonly<{
  value: LeaveTravelValue;
  onChange: (next: LeaveTravelValue) => void;
  /** آخر يوم إجازة؛ يُحسب منه موعد العودة لتحذير التأشيرة. */
  endDate: string;
  idPrefix: string;
}>) {
  const { t } = useTranslation();
  const expectedReturn = endDate ? expectedReturnDate(endDate) : '';
  const visaBeforeReturn = Boolean(
    value.isTravel && value.visaExpiry && expectedReturn && value.visaExpiry < expectedReturn,
  );

  return (
    <div className="space-y-2 rounded-xl border border-border/70 bg-card p-3">
      <Checkbox
        checked={value.isTravel}
        onCheckedChange={(checked) => onChange({ ...value, isTravel: Boolean(checked) })}
        className="text-xs font-bold text-foreground"
      >
        <span className="ms-1 flex items-center gap-1.5">
          <Plane size={14} className="text-primary" />
          {t('leaveIsTravel')}
        </span>
      </Checkbox>

      {value.isTravel && (
        <div className="grid grid-cols-1 gap-3 border-t border-border/30 pt-2 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor={`${idPrefix}-visa-no`}>{t('leaveVisaNo')}</Label>
            <Input
              id={`${idPrefix}-visa-no`}
              value={value.visaNo}
              onChange={(e) => onChange({ ...value, visaNo: e.target.value })}
              className="h-9 font-mono"
              dir="ltr"
            />
          </div>
          <DateField
            label={t('leaveVisaExpiry')}
            value={value.visaExpiry}
            onChange={(visaExpiry) => onChange({ ...value, visaExpiry })}
          />
        </div>
      )}

      {visaBeforeReturn && (
        <p className="flex items-start gap-2 text-xs text-warning">
          <TriangleAlert size={14} className="mt-0.5 shrink-0" />
          <span>{t('leaveVisaBeforeReturnWarning', { date: expectedReturn })}</span>
        </p>
      )}
    </div>
  );
}
