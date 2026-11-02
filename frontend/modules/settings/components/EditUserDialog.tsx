import { useTranslation } from 'react-i18next';
import { BaseInput } from '@shared/components/ui/base-input';
import { Button } from '@shared/components/ui/button';
import { Checkbox } from '@shared/components/ui/checkbox';
import { Badge } from '@shared/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@shared/components/ui/dialog';
import { Label } from '@shared/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import type { AppRole } from '@shared/constants/permissionDefaults';
import { ROLES, ROLE_LABEL_KEYS } from '@modules/settings/lib/usersAndPermissions';

export type EditUserForm = Readonly<{
  name: string;
  email: string;
  password: string;
  role: AppRole;
  isActive: boolean;
  isSuperAdmin: boolean;
}>;

type EditUserDialogProps = Readonly<{
  open: boolean;
  direction: 'rtl' | 'ltr';
  form: EditUserForm;
  saving: boolean;
  canManageSuperAdmin: boolean;
  activeSuperAdminCount: number;
  onClose: () => void;
  onFormChange: (form: EditUserForm) => void;
  onSave: () => void;
}>;

export function EditUserDialog({
  open,
  direction,
  form,
  saving,
  canManageSuperAdmin,
  activeSuperAdminCount,
  onClose,
  onFormChange,
  onSave,
}: EditUserDialogProps) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onOpenChange={(nextOpen) => { if (!nextOpen && !saving) onClose(); }}>
      <DialogContent className="sm:max-w-md" dir={direction}>
        <DialogHeader>
          <DialogTitle>{t('editUserTitle')}</DialogTitle>
          <DialogDescription>{t('editUserDescription')}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <BaseInput label={t('userName')} id="edit-user-name" value={form.name} onChange={(event) => onFormChange({ ...form, name: event.target.value })} placeholder={t('userNamePlaceholder')} disabled={saving} />
          <BaseInput label={t('email')} id="edit-user-email" type="email" value={form.email} onChange={(event) => onFormChange({ ...form, email: event.target.value })} placeholder="example@muhimmat.com" dir="ltr" disabled={saving} />
          <div className="space-y-2">
            <Label>{t('role')}</Label>
            <Select value={form.role} onValueChange={(role) => onFormChange({ ...form, role: role as AppRole })} disabled={saving}>
              <SelectTrigger><SelectValue placeholder={t('selectRole')} /></SelectTrigger>
              <SelectContent>
                {ROLES.map((role) => <SelectItem key={role} value={role}>{t(ROLE_LABEL_KEYS[role])}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-2 py-2">
            <Checkbox id="edit-user-active" checked={form.isActive} onCheckedChange={(checked) => onFormChange({ ...form, isActive: Boolean(checked) })} disabled={saving || (form.isSuperAdmin && activeSuperAdminCount <= 1 && form.isActive)} />
            <label id="edit-user-active-label" htmlFor="edit-user-active" className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">{t('activeUserHint')}</label>
          </div>
          {form.isSuperAdmin ? (
            <div className="rounded-lg border border-primary/30 bg-primary/5 p-3">
              <Badge variant="default">{t('superAdminBadge')}</Badge>
              <p className="mt-2 text-sm text-muted-foreground">{t('superAdminUnrestrictedAccess')}</p>
              {canManageSuperAdmin && activeSuperAdminCount <= 1 && (
                <p className="mt-2 text-sm text-warning ">{t('lastSuperAdminWarning')}</p>
              )}
              {canManageSuperAdmin && activeSuperAdminCount > 1 && (
                <div className="mt-3 flex items-center gap-2">
                  <Checkbox
                    id="edit-user-super-admin"
                    checked={form.isSuperAdmin}
                    onCheckedChange={(checked) => onFormChange({ ...form, isSuperAdmin: Boolean(checked) })}
                    disabled={saving}
                  />
                  <label id="edit-user-super-admin-label" htmlFor="edit-user-super-admin" className="text-sm font-medium">{t('superAdminDesignation')}</label>
                </div>
              )}
            </div>
          ) : canManageSuperAdmin ? (
            <div className="rounded-lg border p-3 space-y-2">
              <div className="flex items-center gap-2">
                <Checkbox
                  id="edit-user-super-admin"
                  checked={form.isSuperAdmin}
                  onCheckedChange={(checked) => onFormChange({ ...form, isSuperAdmin: Boolean(checked) })}
                  disabled={saving}
                />
                <label id="edit-user-super-admin-label" htmlFor="edit-user-super-admin" className="text-sm font-medium">{t('superAdminDesignation')}</label>
              </div>
              <p className="text-xs text-muted-foreground">{t('superAdminGrantHint')}</p>
            </div>
          ) : null}
          <BaseInput label={t('newPasswordOptional')} id="edit-user-password" type="password" value={form.password} onChange={(event) => onFormChange({ ...form, password: event.target.value })} placeholder={t('leavePasswordEmpty')} disabled={saving} />
        </div>
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>{t('cancel')}</Button>
          <Button type="button" onClick={onSave} disabled={saving}>{saving ? t('saving') : t('saveChanges')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
