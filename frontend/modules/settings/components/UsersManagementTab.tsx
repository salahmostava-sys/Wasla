import { useTranslation } from 'react-i18next';
import { Pencil, Search, Trash2 } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { ScrollArea } from '@shared/components/ui/scroll-area';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import type { AppRole } from '@shared/hooks/usePermissions';
import { cn } from '@shared/lib/utils';
import { ROLE_LABEL_KEYS, ROLES, type UserRow } from '@modules/settings/lib/usersAndPermissions';
import { UserStatusBadge } from '@modules/settings/components/UserStatusBadge';

type UsersManagementTabProps = Readonly<{
  rows: UserRow[];
  selectedUserId: string | null;
  currentUserId: string | null;
  searchQuery: string;
  searchClasses: { icon: string; input: string };
  savingUserId: string | null;
  canEdit: boolean;
  canDelete: boolean;
  onSearchChange: (query: string) => void;
  onRoleChange: (user: UserRow, role: AppRole) => void;
  onEdit: (user: UserRow) => void;
  onDelete: (user: UserRow) => void;
}>;

export function UsersManagementTab(props: UsersManagementTabProps) {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <div className="relative max-w-md">
        <Search className={props.searchClasses.icon} aria-hidden="true" />
        <Input placeholder={t('searchUsersPlaceholder')} value={props.searchQuery} onChange={(event) => props.onSearchChange(event.target.value)} className={props.searchClasses.input} />
      </div>
      <div className="rounded-2xl border bg-card overflow-hidden">
        <ScrollArea orientation="horizontal" className="w-full">
          <table className="data-table w-full min-w-[820px] text-sm">
            <thead className="bg-muted/40">
              <tr>
                <th className="ta-th text-start">{t('userName')}</th>
                <th className="ta-th text-start">{t('role')}</th>
                <th className="ta-th text-start">{t('email')}</th>
                <th className="ta-th text-start">{t('status')}</th>
                <th className="ta-th text-start">{t('actions')}</th>
              </tr>
            </thead>
            <tbody>
              {props.rows.length > 0
                ? props.rows.map((user) => <UserTableRow key={user.id} user={user} {...props} />)
                : <tr><td colSpan={5} className="ta-td py-10 text-center text-muted-foreground">{t('noSearchResults')}</td></tr>}
            </tbody>
          </table>
        </ScrollArea>
      </div>
    </div>
  );
}

function UserTableRow({ user, selectedUserId, currentUserId, savingUserId, canEdit, canDelete, onRoleChange, onEdit, onDelete }: Readonly<{
  user: UserRow;
  selectedUserId: string | null;
  currentUserId: string | null;
  savingUserId: string | null;
  canEdit: boolean;
  canDelete: boolean;
  onRoleChange: (user: UserRow, role: AppRole) => void;
  onEdit: (user: UserRow) => void;
  onDelete: (user: UserRow) => void;
}>) {
  const { t } = useTranslation();
  return (
    <tr className={cn('border-b last:border-0 hover:bg-muted/20', user.id === selectedUserId && 'bg-primary/5')}>
      <td className="ta-td font-semibold">{user.name || t('unnamedUser')}</td>
      <td className="ta-td">
        <Select value={user.role} onValueChange={(role) => { if (role !== user.role) onRoleChange(user, role as AppRole); }} disabled={!canEdit || savingUserId === user.id}>
          <SelectTrigger className="h-9 w-[170px]"><SelectValue placeholder={t('selectRole')} /></SelectTrigger>
          <SelectContent>{ROLES.map((role) => <SelectItem key={role} value={role}>{t(ROLE_LABEL_KEYS[role])}</SelectItem>)}</SelectContent>
        </Select>
      </td>
      <td className="ta-td text-muted-foreground" dir="ltr">{user.email || t('noEmail')}</td>
      <td className="ta-td"><UserStatusBadge isActive={user.isActive} t={t} /></td>
      <td className="ta-td">
        <div className="flex flex-wrap items-center gap-2">
          {canEdit && <Button variant="outline" size="sm" onClick={() => onEdit(user)}><Pencil size={14} className="me-1" aria-hidden="true" /> {t('edit')}</Button>}
          {canDelete && user.id !== currentUserId && <Button variant="outline" size="sm" onClick={() => onDelete(user)} className="text-destructive hover:text-destructive"><Trash2 size={14} className="me-1" aria-hidden="true" /> {t('delete')}</Button>}
        </div>
      </td>
    </tr>
  );
}
