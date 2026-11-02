import { useTranslation } from 'react-i18next';
import { ShieldAlert } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Checkbox } from '@shared/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { Badge } from '@shared/components/ui/badge';
import { useLanguage } from '@app/providers/LanguageContext';
import { MD_BREAKPOINT_QUERY, useMediaQuery } from '@shared/hooks/useMediaQuery';
import type { AppRole, PagePermission } from '@shared/constants/permissionDefaults';
import { PERMISSION_PAGE_ENTRIES } from '@shared/constants/permissionPages';
import {
  PERMISSION_COLUMNS,
  PERMISSION_GROUPS,
  ROLE_LABEL_KEYS,
  getCellOverrideState,
  getPermissionPageLabel,
  isPermissionFieldApplicable,
  type PermissionOverrideState,
  type UserRow,
} from '@modules/settings/lib/usersAndPermissions';
import { cn } from '@shared/lib/utils';

type PermissionsMatrixTabProps = Readonly<{
  users: UserRow[];
  selectedUser: UserRow | null;
  matrix: Record<string, PagePermission>;
  loading: boolean;
  saving: boolean;
  applyingDefaults: boolean;
  canEdit: boolean;
  isDirty: boolean;
  onSelectUser: (userId: string) => void;
  onApplyDefaults: () => void;
  onSave: () => void;
  onCancel: () => void;
  onSetColumn: (field: keyof PagePermission, checked: boolean) => void;
  onSetCell: (pageKey: string, field: keyof PagePermission, checked: boolean) => void;
  isColumnChecked: (field: keyof PagePermission) => boolean;
}>;

export function PermissionsMatrixTab(props: PermissionsMatrixTabProps) {
  const { t } = useTranslation();
  // One layout at a time: each renders a checkbox per page × action (~1,000 nodes), so
  // mounting both and hiding one with CSS doubled every re-render of the matrix.
  const isDesktop = useMediaQuery(MD_BREAKPOINT_QUERY, true);
  if (!props.selectedUser) {
    return (
      <div className="border bg-card rounded-2xl p-5 flex flex-col items-center justify-center h-[300px] text-muted-foreground">
        <ShieldAlert className="h-12 w-12 opacity-20 mb-3" aria-hidden="true" />
        <p>{t('noUsersForPermissions')}</p>
      </div>
    );
  }
  return (
    <div className="border bg-card rounded-2xl p-5 flex flex-col">
      <MatrixHeader {...props} selectedUser={props.selectedUser} />
      <div className="pt-4">
        {props.loading ? (
          <div className="py-10 flex items-center justify-center text-sm text-muted-foreground">
            {t('permissionsLoading')}
          </div>
        ) : isDesktop ? (
          <PermissionTableDesktop {...props} role={props.selectedUser.role} />
        ) : (
          <PermissionCardsMobile {...props} role={props.selectedUser.role} />
        )}
      </div>
    </div>
  );
}

function MatrixHeader({
  users,
  selectedUser,
  loading,
  saving,
  applyingDefaults,
  canEdit,
  isDirty,
  onSelectUser,
  onApplyDefaults,
  onSave,
  onCancel,
}: PermissionsMatrixTabProps & { selectedUser: UserRow }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-4 pb-4 border-b">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h3 className="text-lg font-bold">{selectedUser.name || t('unnamedUser')}</h3>
          <p className="text-sm text-muted-foreground" dir="ltr">
            {selectedUser.email || t('noEmail')}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
            <Badge variant={selectedUser.isActive ? 'default' : 'secondary'}>
              {selectedUser.isActive ? t('active') : t('inactive')}
            </Badge>
            {selectedUser.isSuperAdmin && (
              <Badge variant="default">{t('superAdminBadge')}</Badge>
            )}
            <span className="text-muted-foreground">
              {t('baseRoleLabel')}: {t(ROLE_LABEL_KEYS[selectedUser.role])}
            </span>
          </div>
          {selectedUser.isSuperAdmin ? (
            <p className="mt-2 text-sm text-muted-foreground">{t('superAdminUnrestrictedAccess')}</p>
          ) : (
            <p className="mt-1 text-sm text-muted-foreground">{t('accessCustomization')}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={selectedUser.id} onValueChange={onSelectUser} disabled={users.length === 0 || loading || saving}>
            <SelectTrigger className="w-[240px]">
              <SelectValue placeholder={t('selectUser')} />
            </SelectTrigger>
            <SelectContent>
              {users.map((user) => (
                <SelectItem key={user.id} value={user.id}>
                  {user.name || t('unnamedUser')} — {t(ROLE_LABEL_KEYS[user.role])}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {isDirty && (
          <Badge variant="outline" className="text-warning border-warning/40 bg-warning/10 ">
            {t('unsavedPermissionChanges')}
          </Badge>
        )}
        {canEdit && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onApplyDefaults}
            disabled={saving || loading || applyingDefaults}
          >
            {t('restoreRoleDefaults')}
          </Button>
        )}
        {canEdit && isDirty && (
          <Button type="button" size="sm" variant="outline" onClick={onCancel} disabled={saving || loading}>
            {t('cancel')}
          </Button>
        )}
        <Button type="button" size="sm" onClick={onSave} disabled={saving || loading || !canEdit || !isDirty}>
          {saving ? t('savingPermissions') : t('savePermissions')}
        </Button>
      </div>
    </div>
  );
}

function OverrideBadge({ state, t }: { state: PermissionOverrideState; t: (key: string) => string }) {
  if (state === 'inherited') {
    return (
      <span className="text-xs text-muted-foreground">{t('permissionInherited')}</span>
    );
  }
  return (
    <Badge
      variant="outline"
      className={cn(
        'text-xs font-normal',
        state === 'custom_allow'
          ? 'border-success/40 text-success bg-success/10'
          : 'border-destructive/40 text-destructive bg-destructive/10',
      )}
    >
      {state === 'custom_allow' ? t('permissionCustomAllow') : t('permissionCustomDeny')}
    </Badge>
  );
}

function PermissionTableDesktop({
  matrix,
  loading,
  canEdit,
  onSetColumn,
  onSetCell,
  isColumnChecked,
  role,
}: PermissionsMatrixTabProps & { role: AppRole }) {
  const { t } = useTranslation();
  const { lang } = useLanguage();

  return (
    <div className="space-y-6">
      {PERMISSION_GROUPS.map((group) => {
        const entries = PERMISSION_PAGE_ENTRIES.filter((e) => group.keys.includes(e.key));
        if (entries.length === 0) return null;
        return (
          <section key={group.id}>
            <h4 className="mb-2 text-sm font-semibold text-foreground">{t(group.labelKey)}</h4>
            <div className="rounded-lg border overflow-x-auto">
              <table className="data-table data-table-compact w-full text-sm">
                <thead className="bg-muted/40">
                  <tr>
                    <th className="ta-th text-start w-[34%]">{t('page')}</th>
                    {PERMISSION_COLUMNS.map(({ field, labelKey }) => (
                      <th key={field} className="ta-th">
                        <div className="flex flex-col items-center gap-1">
                          <span>{t(labelKey)}</span>
                          <Checkbox
                            checked={isColumnChecked(field)}
                            onCheckedChange={(checked) => onSetColumn(field, checked === true)}
                            disabled={!canEdit || loading}
                            aria-label={`${t('selectAll')} — ${t(labelKey)} — ${t(group.labelKey)}`}
                            className="mx-auto"
                          />
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {entries.map((entry) => {
                    const permission = matrix[entry.key];
                    if (!permission) return null;
                    return (
                      <tr key={entry.key} className="border-b last:border-0 hover:bg-muted/20">
                        <td className="ta-td font-medium py-2">{getPermissionPageLabel(entry, lang)}</td>
                        {PERMISSION_COLUMNS.map(({ field }) => (
                          <td key={field} className="ta-td py-2 text-center">
                            {isPermissionFieldApplicable(entry.key, field) ? (
                              <div className="flex flex-col items-center gap-1">
                                <Checkbox
                                  checked={permission[field]}
                                  onCheckedChange={(checked) => onSetCell(entry.key, field, checked === true)}
                                  disabled={!canEdit}
                                  className="mx-auto"
                                  aria-label={`${getPermissionPageLabel(entry, lang)} — ${t(field === 'can_view' ? 'view' : field === 'can_edit' ? 'edit' : field === 'can_delete' ? 'delete' : field === 'can_approve' ? 'approve' : 'pay')}`}
                                />
                                <OverrideBadge
                                  state={getCellOverrideState(role, Boolean(permission[field]), entry.key, field)}
                                  t={t}
                                />
                              </div>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </div>
  );
}

function PermissionCardsMobile({
  matrix,
  canEdit,
  onSetCell,
  role,
}: PermissionsMatrixTabProps & { role: AppRole }) {
  const { t } = useTranslation();
  const { lang } = useLanguage();

  return (
    <div className="space-y-4">
      {PERMISSION_GROUPS.map((group) => {
        const entries = PERMISSION_PAGE_ENTRIES.filter((e) => group.keys.includes(e.key));
        if (entries.length === 0) return null;
        return (
          <section key={group.id} className="space-y-3">
            <h4 className="text-sm font-semibold">{t(group.labelKey)}</h4>
            {entries.map((entry) => {
              const permission = matrix[entry.key];
              if (!permission) return null;
              return (
                <article key={entry.key} className="rounded-lg border p-3 space-y-2 bg-muted/10">
                  <p className="font-medium text-sm">{getPermissionPageLabel(entry, lang)}</p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {PERMISSION_COLUMNS.map(({ field, labelKey }) => {
                      if (!isPermissionFieldApplicable(entry.key, field)) return null;
                      return (
                        <label key={field} className="flex items-start gap-2 text-sm">
                          <Checkbox
                            checked={permission[field]}
                            onCheckedChange={(checked) => onSetCell(entry.key, field, checked === true)}
                            disabled={!canEdit}
                            className="mt-0.5"
                          />
                          <span className="flex flex-col gap-0.5">
                            <span>{t(labelKey)}</span>
                            <OverrideBadge
                              state={getCellOverrideState(role, Boolean(permission[field]), entry.key, field)}
                              t={t}
                            />
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </article>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}
