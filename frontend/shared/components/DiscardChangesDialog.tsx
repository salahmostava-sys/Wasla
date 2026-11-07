import { useTranslation } from 'react-i18next';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from './ui/alert-dialog';

export function DiscardChangesDialog({ open, onOpenChange, onDiscard }: Readonly<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDiscard: () => void;
}>) {
  const { t, i18n } = useTranslation();
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent dir={i18n.dir()} className="max-w-sm">
        <AlertDialogHeader>
          <AlertDialogTitle>{t('discardEmployeeChangesTitle')}</AlertDialogTitle>
          <AlertDialogDescription>{t('discardEmployeeChangesDescription')}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('continueEditing')}</AlertDialogCancel>
          <AlertDialogAction onClick={onDiscard}>{t('discardChanges')}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
