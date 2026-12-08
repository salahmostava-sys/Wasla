import { useTranslation } from 'react-i18next';
import { useState } from 'react';
import { CalendarCheck } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@shared/components/ui/dialog';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { Label } from '@shared/components/ui/label';
import { DateField } from '@shared/components/ui/date-field';
import { toast } from '@shared/components/ui/sonner';
import { logError } from '@shared/lib/logger';
import { todayISO } from '@shared/lib/formatters';
import { getErrorMessage } from '@services/serviceError';
import { leaveService } from '@services/leaveService';
import type { AbsenceRequest } from '@shared/lib/leaveAbsence';

type Props = Readonly<{
  request: AbsenceRequest | null;
  /** أول يوم سجّله الحضور حاضراً بعد موعد العودة — يُقترح تاريخاً للمباشرة. */
  hintDate?: string | null;
  /** موعد العودة المتوقع لإجازة اعتُمدت بعد انتهائها — اقتراح لا تسجيل. */
  suggestedDate?: string | null;
  onClose: () => void;
  onSaved: () => void;
}>;

/** «سجّل المباشرة» لإجازة معتمدة، أو التراجع عن مباشرة سُجّلت خطأً. */
export function RecordReturnDialog({ request, hintDate, suggestedDate, onClose, onSaved }: Props) {
  const { t, i18n } = useTranslation();
  const today = todayISO();
  const [returnedOn, setReturnedOn] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const recorded = Boolean(request?.returned_on);

  // يُعاد الضبط حين يُفتح طلب آخر فقط، لا حين يُعاد جلب التلميح.
  const [openedId, setOpenedId] = useState<string | undefined>(undefined);
  if (request?.id !== openedId) {
    setOpenedId(request?.id);
    setReturnedOn(hintDate ?? suggestedDate ?? today);
    setNote('');
  }

  const save = async (date: string | null) => {
    if (!request) return;
    setBusy(true);
    try {
      if (date === null) await leaveService.recordReturn(request.id, null);
      else await leaveService.recordReturn(request.id, date, note.trim() || undefined);
      toast.success(date === null ? t('leaveReturnUndone') : t('leaveReturnSaved'));
      onSaved();
      onClose();
    } catch (error) {
      logError('[Leaves] record return failed', error);
      toast.error(t('leaveReturnFailed'), { description: getErrorMessage(error), duration: 8000 });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={Boolean(request)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-md" dir={i18n.dir()}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarCheck size={18} /> {recorded ? t('leaveUndoReturn') : t('leaveRecordReturn')}
          </DialogTitle>
          <DialogDescription>{request?.employee_name}</DialogDescription>
        </DialogHeader>

        {recorded ? (
          <p className="text-sm text-muted-foreground">
            {t('leaveReturnRecordedOn', { date: request?.returned_on })}
          </p>
        ) : (
          <div className="flex flex-col gap-3 py-1">
            <DateField
              label={t('leaveReturnDate')}
              value={returnedOn}
              onChange={setReturnedOn}
              minValue={request?.start_date}
              maxValue={today}
              isRequired
            />
            {hintDate ? (
              <p className="text-xs text-muted-foreground">{t('leaveReturnHintPrefill', { date: hintDate })}</p>
            ) : null}
            {!hintDate && suggestedDate ? (
              <p className="text-xs text-muted-foreground">{t('leaveReturnSuggestedEnded', { date: suggestedDate })}</p>
            ) : null}
            <div className="space-y-1.5">
              <Label htmlFor="leave-return-note">{t('leaveReturnNote')}</Label>
              <Input id="leave-return-note" value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
          </div>
        )}

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose}>{t('leaveCancel')}</Button>
          {recorded ? (
            <Button variant="destructive" disabled={busy} onClick={() => { save(null).catch(() => {}); }}>
              {busy ? t('leaveSaving') : t('leaveUndoReturn')}
            </Button>
          ) : (
            <Button disabled={busy || !returnedOn} onClick={() => { save(returnedOn).catch(() => {}); }}>
              {busy ? t('leaveSaving') : t('leaveRecordReturn')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
