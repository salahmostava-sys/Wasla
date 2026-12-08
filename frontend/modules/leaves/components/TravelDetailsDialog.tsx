import { useTranslation } from 'react-i18next';
import { useState } from 'react';
import { Plane } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@shared/components/ui/dialog';
import { Button } from '@shared/components/ui/button';
import { toast } from '@shared/components/ui/sonner';
import { logError } from '@shared/lib/logger';
import { getErrorMessage } from '@services/serviceError';
import { leaveService } from '@services/leaveService';
import type { AbsenceRequest } from '@shared/lib/leaveAbsence';
import { LeaveTravelFields, type LeaveTravelValue } from '@modules/leaves/components/LeaveTravelFields';

type Props = Readonly<{
  request: AbsenceRequest | null;
  onClose: () => void;
  onSaved: () => void;
}>;

const toValue = (request: AbsenceRequest | null): LeaveTravelValue => ({
  isTravel: Boolean(request?.is_travel),
  visaNo: request?.exit_reentry_visa_no ?? '',
  visaExpiry: request?.exit_reentry_visa_expiry ?? '',
});

/** تعديل السفر والتأشيرة على طلب معتمد (التأشيرة تُستخرج عادةً بعد الاعتماد). */
export function TravelDetailsDialog({ request, onClose, onSaved }: Props) {
  const { t, i18n } = useTranslation();
  const [value, setValue] = useState<LeaveTravelValue>(() => toValue(request));
  const [busy, setBusy] = useState(false);

  // يُعاد ضبط النموذج حين يُفتح طلب آخر فقط؛ إعادة جلب الصفوف (عودة التركيز) لا تمسح ما كُتب.
  const [openedId, setOpenedId] = useState(request?.id);
  if (request?.id !== openedId) {
    setOpenedId(request?.id);
    setValue(toValue(request));
  }

  const handleSave = async () => {
    if (!request) return;
    setBusy(true);
    try {
      await leaveService.updateTravelDetails(request.id, {
        is_travel: value.isTravel,
        exit_reentry_visa_no: value.visaNo || null,
        exit_reentry_visa_expiry: value.visaExpiry || null,
      });
      toast.success(t('leaveTravelSaved'));
      onSaved();
      onClose();
    } catch (error) {
      logError('[Leaves] travel details save failed', error);
      toast.error(t('leaveTravelFailed'), { description: getErrorMessage(error), duration: 8000 });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={Boolean(request)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-md" dir={i18n.dir()}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Plane size={18} /> {t('leaveTravelDetails')}
          </DialogTitle>
          <DialogDescription>{request?.employee_name}</DialogDescription>
        </DialogHeader>

        <LeaveTravelFields
          value={value}
          onChange={setValue}
          endDate={request?.end_date ?? ''}
          idPrefix="travel-details"
        />

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose}>{t('leaveCancel')}</Button>
          <Button disabled={busy} onClick={() => { handleSave().catch(() => {}); }}>
            {busy ? t('leaveSaving') : t('leaveSave')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
