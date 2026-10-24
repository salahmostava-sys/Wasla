import { addDays, format } from 'date-fns';
import { Clock, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@shared/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@shared/components/ui/dialog';
import { Input } from '@shared/components/ui/input';
import { Label } from '@shared/components/ui/label';
import type { Alert } from '@shared/lib/alertsBuilder';
import { formatAlertDate, getAlertTypeLabel } from '../lib/alertsViewModel';

const PRESET_DAYS = ['7', '14', '30', '60'] as const;

export const MIN_DEFER_DAYS = 1;
export const MAX_DEFER_DAYS = 365;

/** التأجيل يُخفي التنبيه حتى هذا التاريخ، فمدة غير صحيحة تُمنع قبل الإرسال لا بعده بـ toast. */
export const parseDeferDays = (raw: string): { days: number; invalid: boolean } => {
  const days = Number(raw);
  return {
    days,
    invalid: !Number.isInteger(days) || days < MIN_DEFER_DAYS || days > MAX_DEFER_DAYS,
  };
};

export function DeferAlertDialog({
  alert,
  days,
  onDaysChange,
  saving,
  isRTL,
  onClose,
  onConfirm,
}: Readonly<{
  alert: Alert | null;
  days: string;
  onDaysChange: (next: string) => void;
  saving: boolean;
  isRTL: boolean;
  onClose: () => void;
  onConfirm: () => void;
}>) {
  const { t } = useTranslation();
  const { days: parsedDays, invalid } = parseDeferDays(days);
  const returnsOn = invalid ? '' : formatAlertDate(format(addDays(new Date(), parsedDays), 'yyyy-MM-dd'));

  return (
    <Dialog open={Boolean(alert)} onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent dir={isRTL ? 'rtl' : 'ltr'} className="max-h-[calc(100dvh-2rem)] w-[calc(100%-1.5rem)] max-w-md overflow-y-auto">
        <DialogHeader><DialogTitle>{t('alertsDeferTitle')}</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div className="bg-muted/50 rounded-lg p-3">
            <p className="text-sm font-medium">{alert && getAlertTypeLabel(alert.type)}</p>
            <p className="text-sm text-muted-foreground mt-1">{alert?.entityName}</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="alert-defer-days">{t('alertsDeferDaysLabel')}</Label>
            <div className="flex gap-2">
              {PRESET_DAYS.map((preset) => (
                <Button
                  variant="ghost"
                  type="button"
                  key={preset}
                  disabled={saving}
                  aria-pressed={days === preset}
                  onClick={() => onDaysChange(preset)}
                  className={`h-11 sm:h-10 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors flex-1 border ${
                    days === preset
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-[var(--ds-field-bg)] border-[var(--ds-field-border)] text-muted-foreground hover:bg-accent'
                  }`}
                >
                  {t('alertsDaysShort', { count: Number(preset) })}
                </Button>
              ))}
            </div>
            <Input
              id="alert-defer-days"
              type="number"
              min={MIN_DEFER_DAYS}
              max={MAX_DEFER_DAYS}
              step="1"
              inputMode="numeric"
              value={days}
              disabled={saving}
              onChange={(event) => onDaysChange(event.target.value)}
              aria-invalid={invalid}
              aria-describedby="alert-defer-days-hint"
            />
            <p id="alert-defer-days-hint" className={`text-xs ${invalid ? 'text-destructive' : 'text-muted-foreground'}`}>
              {invalid
                ? t('alertsDeferInvalidBody', { min: MIN_DEFER_DAYS, max: MAX_DEFER_DAYS })
                : t('alertsDeferReturnsHint', { date: returnsOn })}
            </p>
          </div>
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" className="h-11 sm:h-10" onClick={onClose} disabled={saving}>{t('cancel')}</Button>
          <Button className="h-11 sm:h-10" onClick={onConfirm} disabled={saving || invalid}>
            {saving ? <Loader2 className="animate-spin" /> : <Clock />}
            {invalid ? t('alertCardDefer') : t('alertsDeferWithDays', { count: parsedDays })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
