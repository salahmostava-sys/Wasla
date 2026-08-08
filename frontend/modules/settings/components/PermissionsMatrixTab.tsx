import { useTranslation } from 'react-i18next';
import { ShieldAlert } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Checkbox } from '@shared/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { useLanguage } from '@app/providers/LanguageContext';
import type { PagePermission } from '@shared/hooks/usePermissions';
import { PERMISSION_PAGE_ENTRIES } from '@shared/constants/permissionPages';
import { PERMISSION_COLUMNS, ROLE_LABEL_KEYS, getPermissionPageLabel, isPermissionFieldApplicable, type UserRow } from '@modules/settings/lib/usersAndPermissions';

type PermissionsMatrixTabProps = Readonly<{
  users: UserRow[];
  selectedUser: UserRow | null;
  matrix: Record<string, PagePermission>;
  loading: boolean;
  saving: boolean;
  applyingDefaults: boolean;
  canEdit: boolean;
  onSelectUser: (userId: string) => void;
  onApplyDefaults: () => void;
  onSave: () => void;
  onSetColumn: (field: keyof PagePermission, checked: boolean) => void;
  onSetCell: (pageKey: string, field: keyof PagePermission, checked: boolean) => void;
  isColumnChecked: (field: keyof PagePermission) => boolean;
}>;

export function PermissionsMatrixTab(props: PermissionsMatrixTabProps) {
  const { t } = useTranslation();
  if (!props.selectedUser) {
    return <div className="border bg-card rounded-2xl p-5 flex flex-col items-center justify-center h-[300px] text-muted-foreground"><ShieldAlert className="h-12 w-12 opacity-20 mb-3" aria-hidden="true" /><p>{t('noUsersForPermissions')}</p></div>;
  }
  return (
    <div className="border bg-card rounded-2xl p-5 flex flex-col">
      <MatrixHeader {...props} selectedUser={props.selectedUser} />
      <div className="pt-4">{props.loading ? <div className="py-10 flex items-center justify-center text-sm text-muted-foreground">{t('permissionsLoading')}</div> : <PermissionTable {...props} />}</div>
    </div>
  );
}

function MatrixHeader({ users, selectedUser, loading, saving, applyingDefaults, canEdit, onSelectUser, onApplyDefaults, onSave }: PermissionsMatrixTabProps & { selectedUser: UserRow }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b">
      <div><h3 className="text-lg font-bold">{selectedUser.name || t('unnamedUser')}</h3><p className="text-sm text-muted-foreground">{t('accessCustomization')}</p></div>
      <div className="flex flex-wrap items-center gap-2">
        <Select value={selectedUser.id} onValueChange={onSelectUser} disabled={users.length === 0 || loading || saving}>
          <SelectTrigger className="w-[240px]"><SelectValue placeholder={t('selectUser')} /></SelectTrigger>
          <SelectContent>{users.map((user) => <SelectItem key={user.id} value={user.id}>{user.name || t('unnamedUser')} - {t(ROLE_LABEL_KEYS[user.role])}</SelectItem>)}</SelectContent>
        </Select>
        {canEdit && <Button type="button" size="sm" variant="outline" onClick={onApplyDefaults} disabled={saving || loading || applyingDefaults}>{t('applyRoleDefaults')}</Button>}
        <Button type="button" size="sm" onClick={onSave} disabled={saving || loading || !canEdit}>{saving ? t('savingPermissions') : t('savePermissions')}</Button>
      </div>
    </div>
  );
}

function PermissionTable({ matrix, loading, canEdit, onSetColumn, onSetCell, isColumnChecked }: PermissionsMatrixTabProps) {
  const { t } = useTranslation();
  const { lang } = useLanguage();
  return (
    <div className="rounded-lg border overflow-x-auto">
      <table className="data-table data-table-compact w-full text-sm">
        <thead className="bg-muted/40"><tr><th className="ta-th text-start w-[40%]">{t('page')}</th>{PERMISSION_COLUMNS.map(({ field, labelKey }) => <th key={field} className="ta-th"><div className="flex flex-col items-center gap-1"><span>{t(labelKey)}</span><Checkbox checked={isColumnChecked(field)} onCheckedChange={(checked) => onSetColumn(field, checked === true)} disabled={!canEdit || loading} aria-label={`${t('selectAll')} — ${t(labelKey)}`} className="mx-auto" /></div></th>)}</tr></thead>
        <tbody>{PERMISSION_PAGE_ENTRIES.map((entry) => {
          const permission = matrix[entry.key];
          if (!permission) return null;
          return <tr key={entry.key} className="border-b last:border-0 hover:bg-muted/20"><td className="ta-td font-medium py-1">{getPermissionPageLabel(entry, lang)}</td>{PERMISSION_COLUMNS.map(({ field }) => <td key={field} className="ta-td py-1 text-center">{isPermissionFieldApplicable(entry.key, field) ? <Checkbox checked={permission[field]} onCheckedChange={(checked) => onSetCell(entry.key, field, checked === true)} disabled={!canEdit} className="mx-auto" /> : <span className="text-muted-foreground">—</span>}</td>)}</tr>;
        })}</tbody>
      </table>
    </div>
  );
}
