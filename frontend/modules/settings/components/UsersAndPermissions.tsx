import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Shield,
  RefreshCw,
  AlertCircle,
  Search,
  UserPlus,
} from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@shared/components/ui/tabs';
import { Alert, AlertDescription, AlertTitle } from '@shared/components/ui/alert';
import { getErrorMessage } from '@services/serviceError';
import { useToast } from '@shared/hooks/use-toast';
import { authService } from '@services/authService';
import { userPermissionService } from '@services/userPermissionService';
import { auditService } from '@services/auditService';
import { useAuth } from '@app/providers/AuthContext';
import { useLanguage } from '@app/providers/LanguageContext';
import { authQueryUserId, useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { usePermissions, type AppRole, type PagePermission } from '@shared/hooks/usePermissions';
import { PERMISSION_PAGE_ENTRIES } from '@shared/constants/permissionPages';
import { defaultQueryRetry } from '@shared/lib/query';
import {
  EMPTY_NEW_USER_FORM,
  EMPTY_USER_ROWS,
  fetchUserRows,
  getDefaultPermissionUpserts,
  getDirection,
  getPermissionUpserts,
  getSearchClasses,
  handleUserDeletion,
  isPermissionFieldApplicable,
  mergeMatrix,
  validateUserForm,
  type UserRow,
} from '@modules/settings/lib/usersAndPermissions';
import { CreateUserDialog } from '@modules/settings/components/CreateUserDialog';
import { UsersManagementTab } from '@modules/settings/components/UsersManagementTab';
import { PermissionsMatrixTab } from '@modules/settings/components/PermissionsMatrixTab';
import { EditUserDialog, type EditUserForm } from '@modules/settings/components/EditUserDialog';
import {
  ApplyRoleDefaultsDialog,
  DeleteUserDialog,
  RoleChangeDialog,
} from '@modules/settings/components/UserPermissionConfirmDialogs';

interface UsersAndPermissionsProps {
  embedded?: boolean;
}

const UsersAndPermissions = ({ embedded = false }: Readonly<UsersAndPermissionsProps>) => {
  const { t } = useTranslation();
  const { isRTL } = useLanguage();
  const { toast } = useToast();
  const { user, loading: authLoading } = useAuth();
  const queryClient = useQueryClient();
  const { enabled, userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  const { permissions: settingsPerm } = usePermissions('settings');

  const [rows, setRows] = useState<UserRow[]>([]);
  const {
    data: usersRows = EMPTY_USER_ROWS,
    isLoading: loading,
    error: usersError,
    refetch: refetchUsersData,
  } = useQuery({
    queryKey: ['users-and-permissions', uid, 'rows'],
    enabled,
    queryFn: fetchUserRows,
    retry: defaultQueryRetry,
    staleTime: 60_000,
  });
  const [activeTab, setActiveTab] = useState('users');
  const [searchQuery, setSearchQuery] = useState('');
  const [savingId, setSavingId] = useState<string | null>(null);
  const [permUserId, setPermUserId] = useState<string | null>(null);
  const [matrix, setMatrix] = useState<Record<string, PagePermission>>({});
  const [matrixLoading, setMatrixLoading] = useState(false);
  const [savingMatrix, setSavingMatrix] = useState(false);
  const [createUserOpen, setCreateUserOpen] = useState(false);
  const [newUserForm, setNewUserForm] = useState(EMPTY_NEW_USER_FORM);
  const [creatingUser, setCreatingUser] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<UserRow | null>(null);
  const [deletingUserId, setDeletingUserId] = useState<string | null>(null);

  const [editTarget, setEditTarget] = useState<UserRow | null>(null);
  const [editUserForm, setEditUserForm] = useState<EditUserForm>({ name: '', email: '', password: '', role: 'viewer', isActive: true });
  const [editingUser, setEditingUser] = useState(false);

  const [roleChangeTarget, setRoleChangeTarget] = useState<{ user: UserRow; newRole: AppRole } | null>(null);
  const [applyingRole, setApplyingRole] = useState(false);
  const [applyDefaultsOpen, setApplyDefaultsOpen] = useState(false);
  const [applyingDefaults, setApplyingDefaults] = useState(false);

  // Access to this page (viewing and managing other users' roles/permissions) is driven by the
  // "settings" permission itself, not hardcoded to the admin role — an admin can delegate it to
  // anyone via the permissions matrix below (see supabase/migrations/*_allow_settings_delegate_*).
  const canView = settingsPerm.can_view;
  const canEdit = settingsPerm.can_edit;
  const canDelete = settingsPerm.can_delete;
  const currentUserId = user?.id ?? null;
  const direction = getDirection(isRTL);
  const searchClasses = getSearchClasses(isRTL);

  useEffect(() => {
    setRows(usersRows);
  }, [usersRows]);

  useEffect(() => {
    if (!usersError) return;
    const message = getErrorMessage(usersError, t('usersPermissionsLoadError'));
    toast({
      title: t('usersLoadErrorTitle'),
      description: message,
      variant: 'destructive',
    });
  }, [usersError, t, toast]);

  const selectedUser = useMemo(() => rows.find((r) => r.id === permUserId) ?? null, [rows, permUserId]);

  const filteredRows = useMemo(() => {
    if (!searchQuery.trim()) return rows;
    const q = searchQuery.toLowerCase();
    return rows.filter((r) => 
      r.name.toLowerCase().includes(q) || 
      r.email?.toLowerCase().includes(q)
    );
  }, [rows, searchQuery]);

  const loadMatrix = useCallback(async (userId: string, role: AppRole) => {
    if (!canView) return;
    setMatrixLoading(true);
    try {
      const data = await userPermissionService.getUserPermissions(userId);
      setMatrix(mergeMatrix(role, (data || [])));
    } catch (err: unknown) {
      const message = getErrorMessage(err, t('permissionsLoadError'));
      toast({ title: t('errorLoading'), description: message, variant: 'destructive' });
    } finally {
      setMatrixLoading(false);
    }
  }, [canView, t, toast]);

  useEffect(() => {
    if (rows.length && !permUserId) {
      setPermUserId(rows[0].id);
    }
  }, [rows, permUserId]);

  useEffect(() => {
    if (!permUserId || !canView) return;
    const u = rows.find((r) => r.id === permUserId);
    if (!u) return;
    loadMatrix(u.id, u.role).catch(() => {});
  }, [permUserId, rows, canView, loadMatrix]);

  // Applies a role change AND writes the role's default permissions into
  // user_permissions (the real source of truth for both UI and RLS). Without
  // this, changing the role alone would leave the user's actual access
  // unchanged. Runs only after explicit confirmation (see roleChangeTarget).
  const updateRole = async (userId: string, role: AppRole) => {
    if (!canEdit) return;
    const previousRole = rows.find((r) => r.id === userId)?.role ?? null;
    setSavingId(userId);
    try {
      await userPermissionService.upsertRole(userId, role);
      await Promise.all(getDefaultPermissionUpserts(userId, role));
      await auditService.logAdminAction({
        action: 'users.role_change',
        table_name: 'user_roles',
        record_id: userId,
        meta: { new_role: role, previous_role: previousRole },
      });

      setRows((prev) => prev.map((r) => (r.id === userId ? { ...r, role } : r)));
      toast({ title: t('roleUpdated') });
      await queryClient.invalidateQueries({ queryKey: ['permissions', userId] });
      if (userId === permUserId) {
        await loadMatrix(userId, role);
      }
    } catch (err: unknown) {
      const message = getErrorMessage(err, t('errorSaving'));
      toast({
        title: t('roleUpdateFailed'),
        description: message,
        variant: 'destructive',
      });
    } finally {
      setSavingId(null);
    }
  };

  const confirmRoleChange = async () => {
    if (!roleChangeTarget) return;
    setApplyingRole(true);
    await updateRole(roleChangeTarget.user.id, roleChangeTarget.newRole);
    setApplyingRole(false);
    setRoleChangeTarget(null);
  };

  const applyRoleDefaults = async () => {
    if (!canEdit || !selectedUser) return;
    setApplyingDefaults(true);
    try {
      await Promise.all(getDefaultPermissionUpserts(selectedUser.id, selectedUser.role));
      await auditService.logAdminAction({
        action: 'permissions.reset_to_role_defaults',
        table_name: 'user_permissions',
        record_id: selectedUser.id,
        meta: { role: selectedUser.role },
      });
      toast({ title: t('roleDefaultsApplied') });
      await queryClient.invalidateQueries({ queryKey: ['permissions', selectedUser.id] });
      await loadMatrix(selectedUser.id, selectedUser.role);
    } catch (err: unknown) {
      const message = getErrorMessage(err, t('permissionsSaveFailed'));
      toast({ title: t('errorSaving'), description: message, variant: 'destructive' });
    } finally {
      setApplyingDefaults(false);
      setApplyDefaultsOpen(false);
    }
  };

  const setCell = (pageKey: string, field: keyof PagePermission, value: boolean) => {
    setMatrix((prev) => ({
      ...prev,
      [pageKey]: { ...prev[pageKey], [field]: value },
    }));
  };

  const setColumnAll = (field: keyof PagePermission, value: boolean) => {
    setMatrix((prev) => {
      const next: Record<string, PagePermission> = { ...prev };
      for (const { key } of PERMISSION_PAGE_ENTRIES) {
        if (next[key] && isPermissionFieldApplicable(key, field)) {
          next[key] = { ...next[key], [field]: value };
        }
      }
      return next;
    });
  };

  const isColumnAllChecked = (field: keyof PagePermission) =>
    PERMISSION_PAGE_ENTRIES.length > 0 &&
    PERMISSION_PAGE_ENTRIES
      .filter(({ key }) => isPermissionFieldApplicable(key, field))
      .every(({ key }) => matrix[key]?.[field]);

  const saveMatrix = async () => {
    if (!canEdit || !selectedUser) return;
    setSavingMatrix(true);
    try {
      // Persist the full frontend-selected matrix. Role defaults are only templates for
      // first-time setup, not the source of truth after the admin saves permissions.
      await Promise.all(getPermissionUpserts(matrix, selectedUser.id));
      await auditService.logAdminAction({
        action: 'permissions.update',
        table_name: 'user_permissions',
        record_id: selectedUser.id,
        meta: { target_user_role: selectedUser.role },
      });
      toast({ title: t('permissionsSaved') });
      await queryClient.invalidateQueries({ queryKey: ['permissions', selectedUser.id] });
      await loadMatrix(selectedUser.id, selectedUser.role);
    } catch (err: unknown) {
      const message = getErrorMessage(err, t('permissionsSaveFailed'));
      toast({ title: t('errorSaving'), description: message, variant: 'destructive' });
    } finally {
      setSavingMatrix(false);
    }
  };

  const updateNewUserField = <K extends keyof typeof EMPTY_NEW_USER_FORM>(
    key: K,
    value: (typeof EMPTY_NEW_USER_FORM)[K],
  ) => {
    setNewUserForm((prev) => ({ ...prev, [key]: value }));
  };

  const resetNewUserForm = () => {
    setNewUserForm(EMPTY_NEW_USER_FORM);
  };

  const createUser = async () => {
    if (!canEdit) return;
    const name = newUserForm.name.trim();
    const email = newUserForm.email.trim().toLowerCase();
    // Trim so a stray space can't become an invisible part of the stored
    // password (the login flow trims too — both sides must match).
    const password = newUserForm.password.trim();

    const errorMsg = validateUserForm(t, name, email, password);
    if (errorMsg) {
      toast({ title: errorMsg, variant: 'destructive' });
      return;
    }

    setCreatingUser(true);
    try {
      const created = await authService.createManagedUser({
        name,
        email,
        password,
        role: newUserForm.role,
      });
      await Promise.all(getDefaultPermissionUpserts(created.user_id, newUserForm.role));
      toast({ title: t('userCreated') });
      setCreateUserOpen(false);
      resetNewUserForm();
      await refetchUsersData();
      if (created.user_id) {
        setPermUserId(created.user_id);
      }
    } catch (err: unknown) {
      const message = getErrorMessage(err, t('userCreateFailed'));
      toast({
        title: t('userCreateFailed'),
        description: message,
        variant: 'destructive',
      });
    } finally {
      setCreatingUser(false);
    }
  };

  const openEditModal = (row: UserRow) => {
    setEditTarget(row);
    setEditUserForm({
      name: row.name,
      email: row.email || '',
      password: '',
      role: row.role,
      isActive: row.isActive,
    });
  };

  const saveEditUser = async () => {
    if (!canEdit || !editTarget) return;
    const name = editUserForm.name.trim();
    const email = editUserForm.email.trim().toLowerCase();
    // Trim so a reset password never carries a stray space (login trims too).
    const password = editUserForm.password.trim();

    const errorMsg = validateUserForm(t, name, email, password || undefined);
    if (errorMsg) {
      toast({ title: errorMsg, variant: 'destructive' });
      return;
    }

    setEditingUser(true);
    try {
      await authService.updateManagedUser(editTarget.id, {
        name,
        email,
        password: password || undefined,
        role: editUserForm.role,
        is_active: editUserForm.isActive,
      });
      await auditService.logAdminAction({
        action: 'users.update',
        table_name: 'auth.users',
        record_id: editTarget.id,
        meta: { name, email, role: editUserForm.role, is_active: editUserForm.isActive },
      });
      toast({ title: t('userUpdated') });
      setEditTarget(null);
      await refetchUsersData();
    } catch (err: unknown) {
      const message = getErrorMessage(err, t('userUpdateFailed'));
      toast({
        title: t('userUpdateFailed'),
        description: message,
        variant: 'destructive',
      });
    } finally {
      setEditingUser(false);
    }
  };

  const deleteUser = async () => {
    if (!canDelete || !deleteTarget) return;
    await handleUserDeletion({
      target: deleteTarget,
      currentUserId,
      authService,
      setDeletingUserId,
      setPermUserId,
      setDeleteTarget,
      refetchUsersData,
      toast,
      permUserId,
      t,
    });
  };

  if (authLoading) {
    return (
      <div className="border bg-card p-6 text-sm text-muted-foreground rounded-2xl" dir={direction}>
        {t('sessionChecking')}
      </div>
    );
  }

  if (!canView) {
    return (
      <Alert variant="destructive" className="rounded-xl">
        <AlertCircle className="h-4 w-4" />
        <AlertTitle>{t('unavailable')}</AlertTitle>
        <AlertDescription>
          {t('manageUsersAccessDenied')}
        </AlertDescription>
      </Alert>
    );
  }

  if (loading) {
    return (
      <div className="border bg-card p-6 text-sm text-muted-foreground rounded-2xl" dir={direction}>
        {t('usersPermissionsLoading')}
      </div>
    );
  }

  return (
    <div className="space-y-6" dir={direction}>
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <div className="space-y-4 border-b border-border pb-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <h2 className={`${embedded ? 'text-lg' : 'text-xl'} flex items-center gap-2 font-semibold text-foreground`}>
            <Shield size={18} className="me-1" />
            {t('usersPermissionsTitle')}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">{t('usersPermissionsDescription')}</p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Button variant="outline" size="sm" className="gap-2" onClick={() => refetchUsersData().catch(() => {})}>
                <RefreshCw size={14} />
                {t('refresh')}
              </Button>
              {canEdit && (
                <Button type="button" size="sm" className="gap-2" onClick={() => setCreateUserOpen(true)}>
                  <UserPlus size={15} />
                  {t('addUser')}
                </Button>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <TabsList className="grid w-full shrink-0 grid-cols-2 lg:w-72">
              <TabsTrigger value="users">{t('users')}</TabsTrigger>
              <TabsTrigger value="permissions">{t('permissions')}</TabsTrigger>
            </TabsList>
            {activeTab === 'users' && (
              <div className="relative w-full lg:max-w-md">
                <Search className={searchClasses.icon} aria-hidden="true" />
                <Input
                  placeholder={t('searchUsersPlaceholder')}
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  className={searchClasses.input}
                />
              </div>
            )}
          </div>
        </div>

        <TabsContent value="users" className="space-y-4">
          <UsersManagementTab
            rows={filteredRows}
            selectedUserId={permUserId}
            currentUserId={currentUserId}
            savingUserId={savingId}
            canEdit={canEdit}
            canDelete={canDelete}
            onRoleChange={(userRow, newRole) => setRoleChangeTarget({ user: userRow, newRole })}
            onEdit={openEditModal}
            onDelete={setDeleteTarget}
          />
        </TabsContent>

        <TabsContent value="permissions" className="space-y-4">
          <PermissionsMatrixTab
            users={rows}
            selectedUser={selectedUser}
            matrix={matrix}
            loading={matrixLoading}
            saving={savingMatrix}
            applyingDefaults={applyingDefaults}
            canEdit={canEdit}
            onSelectUser={setPermUserId}
            onApplyDefaults={() => setApplyDefaultsOpen(true)}
            onSave={saveMatrix}
            onSetColumn={setColumnAll}
            onSetCell={setCell}
            isColumnChecked={isColumnAllChecked}
          />
        </TabsContent>
      </Tabs>

      <CreateUserDialog
        open={createUserOpen}
        setOpen={setCreateUserOpen}
        creatingUser={creatingUser}
        newUserForm={newUserForm}
        updateNewUserField={updateNewUserField}
        resetNewUserForm={resetNewUserForm}
        createUser={createUser}
      />

      <EditUserDialog
        open={editTarget !== null}
        direction={direction}
        form={editUserForm}
        saving={editingUser}
        onClose={() => setEditTarget(null)}
        onFormChange={setEditUserForm}
        onSave={saveEditUser}
      />
      <DeleteUserDialog
        target={deleteTarget}
        direction={direction}
        busy={deletingUserId !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={deleteUser}
      />
      <RoleChangeDialog
        target={roleChangeTarget}
        direction={direction}
        busy={applyingRole}
        onClose={() => setRoleChangeTarget(null)}
        onConfirm={confirmRoleChange}
      />
      <ApplyRoleDefaultsDialog
        open={applyDefaultsOpen}
        user={selectedUser}
        direction={direction}
        busy={applyingDefaults}
        onClose={() => setApplyDefaultsOpen(false)}
        onConfirm={applyRoleDefaults}
      />
    </div>
  );
};

export default UsersAndPermissions;
