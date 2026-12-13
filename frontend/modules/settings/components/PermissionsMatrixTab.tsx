import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Activity,
  Car,
  ChevronDown,
  LayoutDashboard,
  Settings2,
  ShieldAlert,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Checkbox } from '@shared/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { Badge } from '@shared/components/ui/badge';
import { useLanguage } from '@app/providers/LanguageContext';
import { MD_BREAKPOINT_QUERY, useMediaQuery } from '@shared/hooks/useMediaQuery';
import type { AppRole, PagePermission } from '@shared/constants/permissionDefaults';
import { PERMISSION_PAGE_ENTRIES, type PermissionPageEntry } from '@shared/constants/permissionPages';
import {
  PERMISSION_COLUMNS,
  PERMISSION_GROUPS,
  ROLE_LABEL_KEYS,
  countGroupViewEnabled,
  getCellOverrideState,
  getPermissionPageLabel,
  getPermissionPageNote,
  isPermissionFieldApplicable,
  type PermissionField,
  type PermissionGroupId,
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

const GROUP_ICONS: Record<PermissionGroupId, LucideIcon> = {
  dashboard: LayoutDashboard,
  hr: Users,
  operations: Activity,
  finance: Wallet,
  fleet: Car,
  system: Settings2,
};

const FIELD_LABEL_KEYS: Record<PermissionField, string> = {
  can_view: 'view',
  can_edit: 'edit',
  can_delete: 'delete',
  can_approve: 'approve',
  can_pay: 'pay',
};

const ENTRY_BY_KEY: ReadonlyMap<string, PermissionPageEntry> = new Map(
  PERMISSION_PAGE_ENTRIES.map((entry) => [entry.key, entry]),
);

function buildInitialOpenGroups(): Record<PermissionGroupId, boolean> {
  return {
    dashboard: true,
    hr: true,
    operations: true,
    finance: true,
    fleet: true,
    system: true,
  };
}

export function PermissionsMatrixTab(props: PermissionsMatrixTabProps) {
  const { t } = useTranslation();
  // One layout at a time: each renders a checkbox per page × action, so mounting
  // both and hiding one with CSS doubled every re-render of the matrix.
  const isDesktop = useMediaQuery(MD_BREAKPOINT_QUERY, true);
  const [openGroups, setOpenGroups] = useState<Record<PermissionGroupId, boolean>>(buildInitialOpenGroups);

  const groupedEntries = useMemo(
    () =>
      PERMISSION_GROUPS.map((group) => ({
        ...group,
        entries: group.keys
          .map((key) => ENTRY_BY_KEY.get(key))
          .filter((entry): entry is PermissionPageEntry => Boolean(entry)),
      })).filter((group) => group.entries.length > 0),
    [],
  );

  const allExpanded = groupedEntries.every((group) => openGroups[group.id]);

  const toggleGroup = (groupId: PermissionGroupId) => {
    setOpenGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  const toggleAllGroups = () => {
    const next = !allExpanded;
    setOpenGroups({
      dashboard: next,
      hr: next,
      operations: next,
      finance: next,
      fleet: next,
      system: next,
    });
  };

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
      <MatrixHeader
        {...props}
        selectedUser={props.selectedUser}
        allExpanded={allExpanded}
        onToggleAllGroups={toggleAllGroups}
      />
      <div className="pt-4">
        {props.loading ? (
          <div className="py-10 flex items-center justify-center text-sm text-muted-foreground">
            {t('permissionsLoading')}
          </div>
        ) : isDesktop ? (
          <PermissionTableDesktop
            {...props}
            role={props.selectedUser.role}
            groups={groupedEntries}
            openGroups={openGroups}
            onToggleGroup={toggleGroup}
          />
        ) : (
          <PermissionCardsMobile
            {...props}
            role={props.selectedUser.role}
            groups={groupedEntries}
            openGroups={openGroups}
            onToggleGroup={toggleGroup}
          />
        )}
      </div>
    </div>
  );
}

type MatrixHeaderProps = PermissionsMatrixTabProps & {
  selectedUser: UserRow;
  allExpanded: boolean;
  onToggleAllGroups: () => void;
};

function MatrixHeader({
  users,
  selectedUser,
  loading,
  saving,
  applyingDefaults,
  canEdit,
  isDirty,
  allExpanded,
  onSelectUser,
  onApplyDefaults,
  onSave,
  onCancel,
  onToggleAllGroups,
}: MatrixHeaderProps) {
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
          <Badge variant="outline" className="text-warning border-warning/40 bg-warning/10">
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
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="ms-auto text-muted-foreground"
          onClick={onToggleAllGroups}
          disabled={loading}
        >
          {allExpanded ? t('collapseAllSections') : t('expandAllSections')}
        </Button>
      </div>
    </div>
  );
}

/** Subtle indicator dot shown only when a cell overrides the base role default. */
function OverrideDot({ state, t }: Readonly<{ state: PermissionOverrideState; t: (key: string) => string }>) {
  if (state === 'inherited') return null;
  const label = state === 'custom_allow' ? t('permissionCustomAllow') : t('permissionCustomDeny');
  return (
    <span
      title={label}
      aria-hidden="true"
      className={cn(
        'absolute -top-1 -end-1.5 h-1.5 w-1.5 rounded-full',
        state === 'custom_allow' ? 'bg-success' : 'bg-destructive',
      )}
    />
  );
}

type GroupedSection = {
  id: PermissionGroupId;
  labelKey: string;
  keys: string[];
  entries: PermissionPageEntry[];
};

type MatrixBodyProps = PermissionsMatrixTabProps & {
  role: AppRole;
  groups: GroupedSection[];
  openGroups: Record<PermissionGroupId, boolean>;
  onToggleGroup: (groupId: PermissionGroupId) => void;
};

function GroupToggleButton({
  group,
  isOpen,
  enabledCount,
  isRTL,
  t,
  onToggle,
  className,
}: Readonly<{
  group: GroupedSection;
  isOpen: boolean;
  enabledCount: number;
  isRTL: boolean;
  t: (key: string) => string;
  onToggle: () => void;
  className?: string;
}>) {
  const GroupIcon = GROUP_ICONS[group.id];
  return (
    <Button
      type="button"
      variant="ghost"
      aria-expanded={isOpen}
      onClick={onToggle}
      className={cn(
        'h-auto w-full justify-start gap-2.5 rounded-none px-3 py-2.5 text-start text-sm font-semibold text-foreground hover:bg-muted/50',
        className,
      )}
    >
      <ChevronDown
        size={16}
        aria-hidden="true"
        className={cn(
          'shrink-0 text-muted-foreground transition-transform duration-150',
          !isOpen && (isRTL ? 'rotate-90' : '-rotate-90'),
        )}
      />
      <GroupIcon size={16} className="shrink-0 text-primary" aria-hidden="true" />
      <span>{t(group.labelKey)}</span>
      <span className="ms-auto rounded-full bg-background/80 border border-border/60 px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">
        {enabledCount}/{group.entries.length}
      </span>
    </Button>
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
  groups,
  openGroups,
  onToggleGroup,
}: MatrixBodyProps) {
  const { t } = useTranslation();
  const { lang, isRTL } = useLanguage();

  return (
    <div className="rounded-xl border border-border overflow-x-clip">
      <table className="data-table data-table-compact w-full border-separate border-spacing-0 text-sm">
        <thead>
          <tr>
            <th className="ta-th sticky top-0 z-20 border-b border-border bg-card text-start w-[38%]">
              {t('page')}
            </th>
            {PERMISSION_COLUMNS.map(({ field, labelKey }) => (
              <th
                key={field}
                className="ta-th sticky top-0 z-20 border-b border-border bg-card text-center"
              >
                <div className="flex flex-col items-center gap-1 py-1">
                  <span>{t(labelKey)}</span>
                  <Checkbox
                    checked={isColumnChecked(field)}
                    onCheckedChange={(checked) => onSetColumn(field, checked === true)}
                    disabled={!canEdit || loading}
                    aria-label={`${t('selectAll')} — ${t(labelKey)}`}
                    className="mx-auto"
                  />
                </div>
              </th>
            ))}
          </tr>
        </thead>
        {groups.map((group) => {
          const isOpen = openGroups[group.id];
          const enabledCount = countGroupViewEnabled(group.keys, matrix);
          return (
            <tbody key={group.id}>
              <tr className="bg-muted/35">
                <td colSpan={PERMISSION_COLUMNS.length + 1} className="p-0 border-b border-border/70">
                  <GroupToggleButton
                    group={group}
                    isOpen={isOpen}
                    enabledCount={enabledCount}
                    isRTL={isRTL}
                    t={t}
                    onToggle={() => onToggleGroup(group.id)}
                  />
                </td>
              </tr>
              {isOpen &&
                group.entries.map((entry) => {
                  const permission = matrix[entry.key];
                  if (!permission) return null;
                  const label = getPermissionPageLabel(entry, lang);
                  const note = getPermissionPageNote(entry, lang);
                  return (
                    <tr key={entry.key} className="hover:bg-muted/20">
                      <td className="ta-td border-b border-border/50 ps-8 pe-3 py-2.5 whitespace-normal">
                        <div className="font-medium text-foreground">{label}</div>
                        {note && <div className="text-xs text-muted-foreground mt-0.5">{note}</div>}
                      </td>
                      {PERMISSION_COLUMNS.map(({ field }) => {
                        const applicable = isPermissionFieldApplicable(entry.key, field);
                        const state = applicable
                          ? getCellOverrideState(role, Boolean(permission[field]), entry.key, field)
                          : 'inherited';
                        return (
                          <td key={field} className="ta-td border-b border-border/50 py-2.5 text-center">
                            {applicable ? (
                              <span className="relative inline-flex items-center justify-center">
                                <Checkbox
                                  checked={permission[field]}
                                  onCheckedChange={(checked) => onSetCell(entry.key, field, checked === true)}
                                  disabled={!canEdit}
                                  className="mx-auto"
                                  aria-label={`${label} — ${t(FIELD_LABEL_KEYS[field])}`}
                                />
                                <OverrideDot state={state} t={t} />
                              </span>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
            </tbody>
          );
        })}
      </table>
    </div>
  );
}

function PermissionCardsMobile({
  matrix,
  canEdit,
  onSetCell,
  role,
  groups,
  openGroups,
  onToggleGroup,
}: MatrixBodyProps) {
  const { t } = useTranslation();
  const { lang, isRTL } = useLanguage();

  return (
    <div className="space-y-3">
      {groups.map((group) => {
        const isOpen = openGroups[group.id];
        const enabledCount = countGroupViewEnabled(group.keys, matrix);
        return (
          <section key={group.id} className="rounded-xl border border-border overflow-hidden">
            <GroupToggleButton
              group={group}
              isOpen={isOpen}
              enabledCount={enabledCount}
              isRTL={isRTL}
              t={t}
              onToggle={() => onToggleGroup(group.id)}
              className="bg-muted/35"
            />
            {isOpen && (
              <div className="divide-y divide-border/60 p-2.5 space-y-2.5">
                {group.entries.map((entry) => {
                  const permission = matrix[entry.key];
                  if (!permission) return null;
                  const label = getPermissionPageLabel(entry, lang);
                  const note = getPermissionPageNote(entry, lang);
                  return (
                    <article key={entry.key} className="pt-2.5 first:pt-0 space-y-2">
                      <div>
                        <p className="font-medium text-sm text-foreground">{label}</p>
                        {note && <p className="text-xs text-muted-foreground">{note}</p>}
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {PERMISSION_COLUMNS.map(({ field, labelKey }) => {
                          if (!isPermissionFieldApplicable(entry.key, field)) return null;
                          const state = getCellOverrideState(role, Boolean(permission[field]), entry.key, field);
                          return (
                            <label key={field} className="flex items-center gap-2 text-sm">
                              <span className="relative inline-flex items-center justify-center">
                                <Checkbox
                                  checked={permission[field]}
                                  onCheckedChange={(checked) => onSetCell(entry.key, field, checked === true)}
                                  disabled={!canEdit}
                                />
                                <OverrideDot state={state} t={t} />
                              </span>
                              <span>{t(labelKey)}</span>
                            </label>
                          );
                        })}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
