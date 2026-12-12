import { RotateCcw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@shared/components/ui/alert-dialog';
import { Button } from '@shared/components/ui/button';

/** Non-destructive confirmation dialog for restoring a cancelled letter. */
export function LetterRestoreConfirmDialog({
  open,
  letterNumber,
  pending,
  onOpenChange,
  onConfirm,
}: Readonly<{
  open: boolean;
  letterNumber: string;
  pending: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}>) {
  const { t, i18n } = useTranslation();
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="max-w-sm" dir={i18n.dir()} role="alertdialog">
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2 text-foreground">
            <RotateCcw size={18} className="text-primary" aria-hidden="true" />
            {t('letterRestoreConfirmTitle', { number: letterNumber })}
          </AlertDialogTitle>
          <AlertDialogDescription>{t('letterRestoreConfirmBody')}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="gap-2">
          <AlertDialogCancel className="min-h-11 sm:min-h-0" disabled={pending}>{t('cancel')}</AlertDialogCancel>
          <Button className="min-h-11 sm:min-h-0" onClick={onConfirm} disabled={pending}>
            {pending ? t('letterRestorePending') : t('letterRestore')}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
