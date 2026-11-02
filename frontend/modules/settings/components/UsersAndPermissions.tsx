import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { getErrorMessage, ServiceError } from '@services/serviceError';
import { useToast } from '@shared/hooks/use-toast';
import { authService } from '@services/authService';
import { userPermissionService } from '@services/userPermissionService';
import { auditService } from '@services/auditService';
import { useAuth } from '@app/providers/AuthContext';
import { useLanguage } from '@app/providers/LanguageContext';
import { authQueryUserId, useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import type { AppRole, PagePermission } from '@shared/constants/permissionDefaults';
import { usePermissions } from '@shared/hooks/usePermissions';
import { PERMISSION_PAGE_ENTRIES } from '@shared/constants/permissionPages';
import { defaultQueryRetry } from '@shared/lib/query';
import {
  EMPTY_NEW_USER_FORM,
  EMPTY_USER_ROWS,
  cloneMatrix,
  computeCustomPermissionUserIds,
  countActiveSuperAdmins,
  fetchUserRows,
  filterUserRows,
  getDefaultPermissionUpserts,
  getDirection,
  getSearchClasses,
  handleUserDeletion,
  isPermissionFieldApplicable,
  matricesEqual,
  mergeMatrix,
  validateUserForm,
  type ActiveFilter,
  type RoleFilter,
  type UserRow,
} from '@modules/settings/lib/usersAndPermissions';
import { permissionService } from '@services/permissionService';
import { settingsQueryKeys } from '@shared/lib/queryKeys/settings';
import { CreateUserDialog } from '@modules/settings/components/CreateUserDialog';
import { UsersManagementTab } from '@modules/settings/components/UsersManagementTab';
import { PermissionsMatrixTab } from '@modules/settings/components/PermissionsMatrixTab';
import { EditUserDialog, type EditUserForm } from '@modules/settings/components/EditUserDialog';
import {
  ApplyRoleDefaultsDialog,
  DeleteUserDialog,
  RoleChangeDialog,
  UnsavedPermissionChangesDialog,
} from '@modules/settings/components/UserPermissionConfirmDialogs';

interface UsersAndPermissionsProps {
  embedded?: boolean;
}

const UsersAndPermissions = ({ embedded = false }: Readonly<UsersAndPermissionsProps>) => {
  const { t } = useTranslation();
  const { isRTL } = useLanguage();
  const { toast } = useToast();
  const { user, loading: authLoading, isSuperAdmin: callerIsSuperAdmin, role: callerRole } = useAuth();
  const queryClient = useQueryClient();
  const { enabled, userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  const { permissions: settingsPerm } = usePermissions('settings');
  const canView = settingsPerm.can_view;
  // Only Super Admin, or an admin with settings management access, manages
  // other users (the same rule as the user_roles / user_permissions RLS).
  const managesUsers = callerIsSuperAdmin || callerRole === 'admin';
  const canEdit = managesUsers && settingsPerm.can_edit;
  const canDelete = managesUsers && settingsPerm.can_delete;

  const [rows, setRows] = useState<UserRow[]>([]);
  const {
    data: usersRows = EMPTY_USER_ROWS,
    isLoading: loading,
    error: usersError,
    refetch: refetchUsersData,
  } = useQuery({
    queryKey: settingsQueryKeys.users(uid),
    enabled,
    queryFn: fetchUserRows,
    retry: defaultQueryRetry,
    staleTime: 5 * 60_000,
  });
  const [activeTab, setActiveTab] = useState('users');
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [activeFilter, setActiveFilter] = useState<ActiveFilter>('all');
  const [savingId, setSavingId] = useState<string | null>(null);
  const [permUserId, setPermUserId] = useState<string | null>(null);
  const [matrix, setMatrix] = useState<Record<string, PagePermission>>({});
  const [savedMatrix, setSavedMatrix] = useState<Record<string, PagePermission>>({});
  const [matrixLoading, setMatrixLoading] = useState(false);
  const [savingMatrix, setSavingMatrix] = useState(false);
  const [createUserOpen, setCreateUserOpen] = useState(false);
  const [newUserForm, setNewUserForm] = useState(EMPTY_NEW_USER_FORM);
  const [creatingUser, setCreatingUser] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<UserRow | null>(null);
  const [deletingUserId, setDeletingUserId] = useState<string | null>(null);

  const [editTarget, setEditTarget] = useState<UserRow | null>(null);
  const [editUserForm, setEditUserForm] = useState<EditUserForm>({ name: '', email: '', password: '', role: 'viewer', isActive: true, isSuperAdmin: false });
  const [editingUser, setEditingUser] = useState(false);

  const [roleChangeTarget, setRoleChangeTarget] = useState<{ user: UserRow; newRole: AppRole } | null>(null);
  const [applyingRole, setApplyingRole] = useState(false);
  const [applyDefaultsOpen, setApplyDefaultsOpen] = useState(false);
  const [applyingDefaults, setApplyingDefaults] = useState(false);
  const [pendingUserSwitch, setPendingUserSwitch] = useState<string | null>(null);
  const [pendingTabSwitch, setPendingTabSwitch] = useState<string | null>(null);

  const {
    data: allPermissionRows = [],
    refetch: refetchAllPermissions,
  } = useQuery({
    queryKey: settingsQueryKeys.allPermissionRows(uid),
    enabled: enabled && canView,
    queryFn: () => permissionService.getAllUserPermissionRows(),
    retry: defaultQueryRetry,
    staleTime: 5 * 60_000,
  });

  const customPermissionUserIds = useMemo(
    () => computeCustomPermissionUserIds(rows, allPermissionRows),
    [rows, allPermissionRows],
  );

  const isMatrixDirty = useMemo(
    () => Object.keys(savedMatrix).length > 0 && !matricesEqual(matrix, savedMatrix),
    [matrix, savedMatrix],
  );
  const matrixDirtyRef = useRef(isMatrixDirty);
  matrixDirtyRef.current = isMatrixDirty;
  const selectedMatrixUserRef = useRef(permUserId);
  selectedMatrixUserRef.current = permUserId;
  const matrixRequestRef = useRef(0);

  // Access to this page (viewing and managing other users' roles/permissions) is driven by the
  // "settings" permission itself, not hardcoded to the admin role — an admin can delegate it to
  // anyone via the permissions matrix below (see supabase/migrations/*_allow_settings_delegate_*).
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
  const activeSuperAdminCount = useMemo(() => countActiveSuperAdmins(rows), [rows]);
  const matrixCanEdit = canEdit && !selectedUser?.isSuperAdmin;

  const filteredRows = useMemo(
    () => filterUserRows(rows, searchQuery, roleFilter, activeFilter),
    [rows, searchQuery, roleFilter, activeFilter],
  );

  const loadMatrix = useCallback(async (userId: string, role: AppRole, force = false) => {
    if (!canView) return;
    const request = ++matrixRequestRef.current;
    setMatrixLoading(true);
    try {
      const data = await userPermissionService.getUserPermissions(userId);
      if (request !== matrixRequestRef.current || selectedMatrixUserRef.current !== userId || (matrixDirtyRef.current && !force)) return;
      const merged = mergeMatrix(role, data || []);
      setMatrix(merged);
      setSavedMatrix(cloneMatrix(merged));
    } catch (err: unknown) {
      if (request === matrixRequestRef.current && selectedMatrixUserRef.current === userId) {
        const message = getErrorMessage(err, t('permissionsLoadError'));
        toast({ title: t('errorLoading'), description: message, variant: 'destructive' });
      }
    } finally {
      if (request === matrixRequestRef.current) setMatrixLoading(false);
    }
  }, [canView, t, toast]);

  const requestUserSwitch = (userId: string) => {
    if (isMatrixDirty) {
      setPendingUserSwitch(userId);
      return;
    }
    setPermUserId(userId);
  };

  const requestTabSwitch = (tab: string) => {
    if (isMatrixDirty && activeTab === 'permissions') {
      setPendingTabSwitch(tab);
      return;
    }
    setActiveTab(tab);
  };

  const discardMatrixChanges = () => {
    setMatrix(cloneMatrix(savedMatrix));
    setPendingUserSwitch(null);
    setPendingTabSwitch(null);
  };

  const confirmDiscardAndContinue = () => {
    setMatrix(cloneMatrix(savedMatrix));
    if (pendingUserSwitch) {
      setPermUserId(pendingUserSwitch);
      setPendingUserSwitch(null);
    }
    if (pendingTabSwitch) {
      setActiveTab(pendingTabSwitch);
      setPendingTabSwitch(null);
    }
  };

  const openPermissionsForUser = (user: UserRow) => {
    if (isMatrixDirty) {
      if (user.id !== permUserId) setPendingUserSwitch(user.id);
      if (activeTab !== 'permissions') setPendingTabSwitch('permissions');
      if (user.id !== permUserId || activeTab !== 'permissions') return;
    }
    setPermUserId(user.id);
    setActiveTab('permissions');
  };

  useEffect(() => {
    if (rows.length && !permUserId) {
      setPermUserId(rows[0].id);
    }
  }, [rows, permUserId]);

  const selectedRole = selectedUser?.role;
  useEffect(() => {
    if (!permUserId || !selectedRole || !canView || matrixDirtyRef.current) return;
    void loadMatrix(permUserId, selectedRole);
  }, [permUserId, selectedRole, canView, loadMatrix]);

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
        await loadMatrix(userId, role, true);
      }
    } catch (err: unknown) {
      const denied = err instanceof ServiceError && (err.message === 'Role change not permitted' ||
        (err.cause != null && typeof err.cause === 'object' && 'code' in err.cause && err.cause.code === '42501'));
      toast({
        title: t('roleUpdateFailed'),
        description: denied ? t('roleChangeDenied') : getErrorMessage(err, t('errorSaving')),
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
      await permissionService.resetUserPermissionsToRoleDefaults(selectedUser.id, selectedUser.role);
      await auditService.logAdminAction({
        action: 'permissions.reset_to_role_defaults',
        table_name: 'user_permissions',
        record_id: selectedUser.id,
        meta: { role: selectedUser.role },
      });
      toast({ title: t('roleDefaultsApplied') });
      await queryClient.invalidateQueries({ queryKey: ['permissions', selectedUser.id] });
      await refetchAllPermissions();
      await loadMatrix(selectedUser.id, selectedUser.role, true);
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
    if (!canEdit || !selectedUser || !isMatrixDirty) return;
    setSavingMatrix(true);
    try {
      await permissionService.updateUserPermissions(selectedUser.id, matrix);
      await auditService.logAdminAction({
        action: 'permissions.update',
        table_name: 'user_permissions',
        record_id: selectedUser.id,
        meta: { target_user_role: selectedUser.role },
      });
      toast({ title: t('permissionsSaved') });
      await queryClient.invalidateQueries({ queryKey: ['permissions', selectedUser.id] });
      await refetchAllPermissions();
      await loadMatrix(selectedUser.id, selectedUser.role, true);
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
      isSuperAdmin: row.isSuperAdmin,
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

    const superAdminChanged = editUserForm.isSuperAdmin !== editTarget.isSuperAdmin;
    if (superAdminChanged) {
      if (!callerIsSuperAdmin) {
        toast({ title: t('superAdminGrantHint'), variant: 'destructive' });
        return;
      }
      if (editTarget.isSuperAdmin && activeSuperAdminCount <= 1 && !editUserForm.isSuperAdmin) {
        toast({ title: t('lastSuperAdminWarning'), variant: 'destructive' });
        return;
      }
    }

    setEditingUser(true);
    try {
      if (superAdminChanged) {
        await userPermissionService.updateSuperAdminStatus(editTarget.id, editUserForm.isSuperAdmin);
      }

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
        meta: {
          name,
          email,
          role: editUserForm.role,
          is_active: editUserForm.isActive,
          is_super_admin: editUserForm.isSuperAdmin,
        },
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
      <Tabs value={activeTab} onValueChange={requestTabSwitch} className="space-y-4">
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
            customPermissionUserIds={customPermissionUserIds}
            roleFilter={roleFilter}
            activeFilter={activeFilter}
            onRoleFilterChange={setRoleFilter}
            onActiveFilterChange={setActiveFilter}
            onRoleChange={(userRow, newRole) => setRoleChangeTarget({ user: userRow, newRole })}
            onEdit={openEditModal}
            onDelete={setDeleteTarget}
            onManagePermissions={openPermissionsForUser}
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
            canEdit={matrixCanEdit}
            isDirty={isMatrixDirty}
            onSelectUser={requestUserSwitch}
            onApplyDefaults={() => setApplyDefaultsOpen(true)}
            onSave={saveMatrix}
            onCancel={discardMatrixChanges}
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
        canManageSuperAdmin={callerIsSuperAdmin}
        activeSuperAdminCount={activeSuperAdminCount}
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
      <UnsavedPermissionChangesDialog
        open={pendingUserSwitch !== null || pendingTabSwitch !== null}
        direction={direction}
        busy={false}
        onClose={() => {
          setPendingUserSwitch(null);
          setPendingTabSwitch(null);
        }}
        onConfirm={confirmDiscardAndContinue}
      />
    </div>
  );
};

export default UsersAndPermissions;
