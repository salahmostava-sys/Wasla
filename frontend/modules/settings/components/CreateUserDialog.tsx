import { BaseInput } from '@shared/components/ui/base-input';
import { useTranslation } from 'react-i18next';
import { Button } from '@shared/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { Label } from '@shared/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@shared/components/ui/dialog';
import { useLanguage } from '@app/providers/LanguageContext';
import type { AppRole } from '@shared/constants/permissionDefaults';
import { EMPTY_NEW_USER_FORM, ROLES, ROLE_LABEL_KEYS } from '@modules/settings/lib/usersAndPermissions';

export function CreateUserDialog({
  open,
  setOpen,
  creatingUser,
  newUserForm,
  updateNewUserField,
  resetNewUserForm,
  createUser
}: Readonly<{
  open: boolean;
  setOpen: (o: boolean) => void;
  creatingUser: boolean;
  newUserForm: typeof EMPTY_NEW_USER_FORM;
  updateNewUserField: <K extends keyof typeof EMPTY_NEW_USER_FORM>(key: K, value: (typeof EMPTY_NEW_USER_FORM)[K]) => void;
  resetNewUserForm: () => void;
  createUser: () => void;
}>) {
  const { t } = useTranslation();
  const { isRTL } = useLanguage();

  return (
    <Dialog
      open={open}
      onOpenChange={(isOpen) => {
        setOpen(isOpen);
        if (!isOpen && !creatingUser) resetNewUserForm();
      }}
    >
      <DialogContent className="sm:max-w-md" dir={isRTL ? 'rtl' : 'ltr'}>
        <DialogHeader>
          <DialogTitle>{t('addUserTitle')}</DialogTitle>
          <DialogDescription>
            {t('addUserDescription')}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <BaseInput label={t('userName')} id="new-user-name"
              value={newUserForm.name}
              onChange={(event) => updateNewUserField('name', event.target.value)}
              placeholder={t('userNamePlaceholder')}
              disabled={creatingUser} />

          <BaseInput label={t('email')} id="new-user-email"
              type="email"
              value={newUserForm.email}
              onChange={(event) => updateNewUserField('email', event.target.value)}
              placeholder="user@example.com"
              disabled={creatingUser} />

          <BaseInput label={t('password')} id="new-user-password"
              type="password"
              value={newUserForm.password}
              onChange={(event) => updateNewUserField('password', event.target.value)}
              placeholder={t('passwordMinimumPlaceholder')}
              disabled={creatingUser} />

          <div className="space-y-2">
            <Label>{t('role')}</Label>
            <Select
              value={newUserForm.role}
              onValueChange={(value) => updateNewUserField('role', value as AppRole)}
              disabled={creatingUser}
            >
              <SelectTrigger>
                <SelectValue placeholder={t('selectRole')} />
              </SelectTrigger>
              <SelectContent>
                {ROLES.map((role) => (
                  <SelectItem key={role} value={role}>
                    {t(ROLE_LABEL_KEYS[role])}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setOpen(false);
              resetNewUserForm();
            }}
            disabled={creatingUser}
          >
            {t('cancel')}
          </Button>
          <Button type="button" onClick={() => { createUser(); }} disabled={creatingUser}>
            {creatingUser ? t('creatingUser') : t('createUser')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
