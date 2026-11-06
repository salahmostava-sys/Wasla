import { useTranslation } from 'react-i18next';
import { KeyRound, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { ScrollArea } from '@shared/components/ui/scroll-area';
import { Badge } from '@shared/components/ui/badge';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@shared/components/ui/dropdown-menu';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import type { AppRole } from '@shared/constants/permissionDefaults';
import { cn } from '@shared/lib/utils';
import {
  ROLE_LABEL_KEYS,
  ROLES,
  type ActiveFilter,
  type RoleFilter,
  type UserRow,
} from '@modules/settings/lib/usersAndPermissions';
import { UserStatusBadge } from '@modules/settings/components/UserStatusBadge';

type UsersManagementTabProps = Readonly<{
  rows: UserRow[];
  selectedUserId: string | null;
  currentUserId: string | null;
  savingUserId: string | null;
  canEdit: boolean;
  canDelete: boolean;
  customPermissionUserIds: Set<string>;
  roleFilter: RoleFilter;
  activeFilter: ActiveFilter;
  onRoleFilterChange: (value: RoleFilter) => void;
  onActiveFilterChange: (value: ActiveFilter) => void;
  onRoleChange: (user: UserRow, role: AppRole) => void;
  onEdit: (user: UserRow) => void;
  onDelete: (user: UserRow) => void;
  onManagePermissions: (user: UserRow) => void;
}>;

export function UsersManagementTab(props: UsersManagementTabProps) {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Select value={props.roleFilter} onValueChange={(v) => props.onRoleFilterChange(v as RoleFilter)}>
          <SelectTrigger className="w-full sm:w-[200px]">
            <SelectValue placeholder={t('filterByRole')} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t('allRoles')}</SelectItem>
            {ROLES.map((role) => (
              <SelectItem key={role} value={role}>
                {t(ROLE_LABEL_KEYS[role])}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={props.activeFilter} onValueChange={(v) => props.onActiveFilterChange(v as ActiveFilter)}>
          <SelectTrigger className="w-full sm:w-[200px]">
            <SelectValue placeholder={t('filterByStatus')} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t('allStatuses')}</SelectItem>
            <SelectItem value="active">{t('activeUsersOnly')}</SelectItem>
            <SelectItem value="inactive">{t('inactiveUsersOnly')}</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <ScrollArea orientation="horizontal" className="w-full">
          <table className="data-table w-full text-sm">
            <thead className="bg-muted/40">
              <tr>
                <th className="ta-th text-start">{t('userName')}</th>
                <th className="ta-th text-start">{t('role')}</th>
                <th className="ta-th text-start">{t('email')}</th>
                <th className="table-col-compact ta-th text-start">{t('status')}</th>
                <th className="ta-th text-start">{t('customPermissions')}</th>
                <th className="table-col-compact ta-th text-start">{t('actions')}</th>
              </tr>
            </thead>
            <tbody>
              {props.rows.length > 0 ? (
                props.rows.map((user) => <UserTableRow key={user.id} user={user} {...props} />)
              ) : (
                <tr>
                  <td colSpan={6} className="ta-td py-10 text-center text-muted-foreground">
                    {t('noSearchResults')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </ScrollArea>
      </div>
    </div>
  );
}

function UserTableRow({
  user,
  selectedUserId,
  currentUserId,
  savingUserId,
  canEdit,
  canDelete,
  customPermissionUserIds,
  onRoleChange,
  onEdit,
  onDelete,
  onManagePermissions,
}: Readonly<{
  user: UserRow;
  selectedUserId: string | null;
  currentUserId: string | null;
  savingUserId: string | null;
  canEdit: boolean;
  canDelete: boolean;
  customPermissionUserIds: Set<string>;
  onRoleChange: (user: UserRow, role: AppRole) => void;
  onEdit: (user: UserRow) => void;
  onDelete: (user: UserRow) => void;
  onManagePermissions: (user: UserRow) => void;
}>) {
  const { t } = useTranslation();
  const hasCustom = customPermissionUserIds.has(user.id);

  return (
    <tr
      className={cn(
        'border-b last:border-0 hover:bg-muted/20 cursor-pointer',
        user.id === selectedUserId && 'bg-primary/5',
      )}
      onClick={() => onManagePermissions(user)}
    >
      <td className="ta-td font-semibold">
        <div className="flex flex-wrap items-center gap-2">
          <span>{user.name || t('unnamedUser')}</span>
          {user.isSuperAdmin && (
            <Badge variant="default" className="font-normal">{t('superAdminBadge')}</Badge>
          )}
        </div>
      </td>
      <td className="ta-td" onClick={(e) => e.stopPropagation()}>
        <Select
          value={user.role}
          onValueChange={(role) => {
            if (role !== user.role) onRoleChange(user, role as AppRole);
          }}
          disabled={!canEdit || savingUserId === user.id}
        >
          <SelectTrigger className="h-9 w-[170px]">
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
      </td>
      {/* dir="ltr" lives on the value, not the cell: on the cell it flips the cell's
          start edge to the left, away from the header's right-hand start edge. */}
      <td className="ta-td text-muted-foreground">
        <span dir="ltr">{user.email || t('noEmail')}</span>
      </td>
      <td className="ta-td">
        <UserStatusBadge isActive={user.isActive} t={t} />
      </td>
      <td className="ta-td">
        {user.isSuperAdmin ? (
          <span className="text-muted-foreground text-xs">—</span>
        ) : hasCustom ? (
          <Badge variant="outline" className="font-normal">
            {t('customPermissionsYes')}
          </Badge>
        ) : (
          <span className="text-muted-foreground text-xs">{t('customPermissionsNo')}</span>
        )}
      </td>
      <td className="ta-td w-14" onClick={(e) => e.stopPropagation()}>
        {(canEdit || (canDelete && user.id !== currentUserId)) && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="size-9" aria-label={`${t('actions')} ${user.name}`}>
                <MoreHorizontal size={18} aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-40">
              {canEdit && (
                <DropdownMenuItem onClick={() => onManagePermissions(user)} className="gap-2">
                  <KeyRound size={14} aria-hidden="true" />
                  {t('managePermissions')}
                </DropdownMenuItem>
              )}
              {canEdit && (
                <DropdownMenuItem onClick={() => onEdit(user)} className="gap-2">
                  <Pencil size={14} aria-hidden="true" />
                  {t('edit')}
                </DropdownMenuItem>
              )}
              {canEdit && canDelete && user.id !== currentUserId && <DropdownMenuSeparator />}
              {canDelete && user.id !== currentUserId && (
                <DropdownMenuItem onClick={() => onDelete(user)} className="gap-2 text-destructive focus:text-destructive">
                  <Trash2 size={14} aria-hidden="true" />
                  {t('delete')}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </td>
    </tr>
  );
}
