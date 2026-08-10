import { CheckCircle, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@shared/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@shared/components/ui/dialog';
import { ResizableTextarea } from '@shared/components/ui/resizable-textarea';
import type { Alert } from '@shared/lib/alertsBuilder';
import { getAlertTypeLabel } from '../lib/alertsViewModel';

export function ResolveAlertDialog({
  alert,
  note,
  onNoteChange,
  saving,
  isRTL,
  onClose,
  onConfirm,
}: Readonly<{
  alert: Alert | null;
  note: string;
  onNoteChange: (next: string) => void;
  saving: boolean;
  isRTL: boolean;
  onClose: () => void;
  onConfirm: () => void;
}>) {
  const { t } = useTranslation();
  return (
    <Dialog open={Boolean(alert)} onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent dir={isRTL ? 'rtl' : 'ltr'} className="max-w-md">
        <DialogHeader><DialogTitle>{t('alertsResolveTitle')}</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div className="bg-muted/50 rounded-lg p-3">
            <p className="text-sm font-medium">{alert && getAlertTypeLabel(alert.type)}</p>
            <p className="text-sm text-muted-foreground mt-1">{alert?.entityName}</p>
          </div>
          <ResizableTextarea
            label={t('alertsNoteOptional')}
            placeholder={t('alertsNotePlaceholder')}
            value={note}
            onChange={(event) => onNoteChange(event.target.value)}
            resizeMode="vertical"
            minHeight={80}
          />
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>{t('cancel')}</Button>
          <Button className="bg-success hover:bg-success/90" onClick={onConfirm} disabled={saving}>
            {saving ? <Loader2 className="animate-spin" /> : <CheckCircle />} {t('alertsConfirmResolve')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
