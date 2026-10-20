import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@shared/components/ui/dialog';
import { Input } from '@shared/components/ui/input';
import { useToast } from '@shared/hooks/use-toast';
import { formatCurrency } from '@shared/lib/formatters';
import { logError } from '@shared/lib/logger';
import { advanceService } from '@services/advanceService';
import { getErrorMessage } from '@services/serviceError';
import type { RestoreWriteOffDialogProps, WriteOffDialogProps } from '../types/advance.types';

export function WriteOffDialog({ employeeName, remaining, advanceIds, onClose, onDone }: Readonly<WriteOffDialogProps>) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const handleWriteOff = async () => {
    setSaving(true);
    try {
      await advanceService.writeOffMany(advanceIds, reason || 'ديون معدومة');
      toast({ title: t('advanceWrittenOffSuccess', { name: employeeName }) });
      onDone();
      onClose();
    } catch (error) {
      logError('[Advances] create failed', error);
      toast({ title: t('advanceOperationError'), description: getErrorMessage(error, t('advanceUnexpectedError')), variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="advances-dialog max-w-md" dir={i18n.dir()}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-destructive"><AlertTriangle size={18} /> {t('advanceWriteOff')}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm">
            <p className="font-semibold text-foreground">{employeeName}</p>
            <p className="mt-1 text-muted-foreground">{t('advanceWriteOffAmount')} <span className="font-bold text-destructive">{formatCurrency(remaining, t('currencySar'))}</span></p>
            <p className="mt-2 flex items-start gap-1.5 text-xs text-muted-foreground">
              <AlertTriangle size={12} className="mt-0.5 shrink-0" aria-hidden />
              {t('advanceWriteOffReversible')}
            </p>
          </div>
          <div>
            <label id="writeoff-reason-label" htmlFor="writeoff-reason" className="mb-1 block text-sm font-medium">{t('advanceWriteOffReason')}</label>
            <Input id="writeoff-reason" value={reason} onChange={(event) => setReason(event.target.value)} placeholder={t('advanceWriteOffPlaceholder')} />
          </div>
        </div>
        <DialogFooter className="mt-2 gap-2">
          <Button variant="outline" onClick={onClose}>{t('cancel')}</Button>
          <Button variant="destructive" onClick={handleWriteOff} disabled={saving}>{saving ? t('saving') : t('advanceWriteOff')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function RestoreWriteOffDialog({ employeeName, advanceIds, onClose, onDone }: Readonly<RestoreWriteOffDialogProps>) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);

  const handleRestore = async () => {
    setSaving(true);
    try {
      await advanceService.restoreWrittenOffMany(advanceIds);
      toast({ title: t('advanceRestoredSuccess', { name: employeeName }) });
      onDone();
      onClose();
    } catch (error) {
      logError('[Advances] update failed', error);
      toast({ title: t('advanceOperationError'), description: getErrorMessage(error, t('advanceUnexpectedError')), variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="advances-dialog max-w-md" dir={i18n.dir()}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-foreground"><RotateCcw size={18} className="text-warning" /> {t('advanceRestoreTitle')}</DialogTitle>
        </DialogHeader>
        <div className="rounded-xl border border-warning/30 bg-warning/10 p-4 text-sm">
          <p className="font-semibold text-foreground">{employeeName}</p>
          <p className="mt-1 text-muted-foreground">{t('advanceRestoreHint')}</p>
        </div>
        <DialogFooter className="mt-2 gap-2">
          <Button variant="outline" onClick={onClose}>{t('cancel')}</Button>
          <Button onClick={handleRestore} disabled={saving} className="bg-warning text-warning-foreground hover:bg-warning/90">
            {saving ? t('saving') : t('advanceRestore')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
