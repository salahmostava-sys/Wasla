import { useTranslation } from 'react-i18next';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@shared/components/ui/alert-dialog';
import type { AppRole } from '@shared/constants/permissionDefaults';
import { buildApplyDefaultsMessage, buildRoleChangeMessage, type UserRow } from '@modules/settings/lib/usersAndPermissions';

type CommonDialogProps = Readonly<{
  direction: 'rtl' | 'ltr';
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}>;

export function DeleteUserDialog({ target, direction, busy, onClose, onConfirm }: CommonDialogProps & Readonly<{ target: UserRow | null }>) {
  const { t } = useTranslation();
  return (
    <AlertDialog open={target !== null} onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <AlertDialogContent dir={direction}>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('deleteUserTitle')}</AlertDialogTitle>
          <AlertDialogDescription>{target ? t('deleteUserNamedDescription', { name: target.name || t('unnamedUser') }) : t('deleteUserDescription')}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>{t('cancel')}</AlertDialogCancel>
          <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={onConfirm} disabled={busy}>{busy ? t('deletingUser') : t('confirmDelete')}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function RoleChangeDialog({ target, direction, busy, onClose, onConfirm }: CommonDialogProps & Readonly<{ target: { user: UserRow; newRole: AppRole } | null }>) {
  const { t } = useTranslation();
  return (
    <AlertDialog open={target !== null} onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <AlertDialogContent dir={direction}>
        <AlertDialogHeader><AlertDialogTitle>{t('changeRoleTitle')}</AlertDialogTitle><AlertDialogDescription>{buildRoleChangeMessage(t, target)}</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>{t('cancel')}</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm} disabled={busy}>{busy ? t('applyingRole') : t('applyRole')}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function ApplyRoleDefaultsDialog({ open, user, direction, busy, onClose, onConfirm }: CommonDialogProps & Readonly<{ open: boolean; user: UserRow | null }>) {
  const { t } = useTranslation();
  return (
    <AlertDialog open={open} onOpenChange={(nextOpen) => { if (!nextOpen && !busy) onClose(); }}>
      <AlertDialogContent dir={direction}>
        <AlertDialogHeader><AlertDialogTitle>{t('applyRoleDefaultsTitle')}</AlertDialogTitle><AlertDialogDescription>{buildApplyDefaultsMessage(t, user)}</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>{t('cancel')}</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm} disabled={busy}>{busy ? t('applyingRole') : t('restoreRoleDefaults')}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function UnsavedPermissionChangesDialog({ direction, busy, onClose, onConfirm, open }: CommonDialogProps & Readonly<{ open: boolean }>) {
  const { t } = useTranslation();
  return (
    <AlertDialog open={open} onOpenChange={(nextOpen) => { if (!nextOpen && !busy) onClose(); }}>
      <AlertDialogContent dir={direction}>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('unsavedPermissionChangesTitle')}</AlertDialogTitle>
          <AlertDialogDescription>{t('unsavedPermissionChangesConfirm')}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>{t('cancel')}</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm} disabled={busy}>{t('discardChanges')}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
