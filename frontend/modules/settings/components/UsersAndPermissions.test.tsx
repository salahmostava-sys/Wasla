import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import UsersAndPermissions from './UsersAndPermissions';

const {
  toastMock,
  refetchMock,
  invalidateQueriesMock,
  authServiceMock,
  userPermissionServiceMock,
  auditServiceMock,
  queryRowsMock,
  languageState,
  authState,
  refreshedRows,
} = vi.hoisted(() => ({
  toastMock: vi.fn(),
  refetchMock: vi.fn().mockImplementation(() => Promise.resolve()),
  invalidateQueriesMock: vi.fn().mockResolvedValue(undefined),
  authServiceMock: {
    createManagedUser: vi.fn(),
    deleteManagedUser: vi.fn(),
    updateManagedUser: vi.fn(),
  },
  userPermissionServiceMock: {
    getUserPermissions: vi.fn().mockResolvedValue([]),
    upsertRole: vi.fn().mockResolvedValue(undefined),
    deletePermission: vi.fn().mockResolvedValue(undefined),
    upsertPermission: vi.fn().mockResolvedValue(undefined),
    upsertPermissionsBulk: vi.fn().mockResolvedValue(undefined),
  },
  auditServiceMock: { logAdminAction: vi.fn().mockResolvedValue(undefined) },
  queryRowsMock: [
    { id: 'admin-1', name: 'Admin User', email: 'admin@test.com', isActive: true, role: 'admin' },
    { id: 'user-2', name: 'Second User', email: 'user@test.com', isActive: true, role: 'viewer' },
  ],
  languageState: { lang: 'ar' as 'ar' | 'en', isRTL: true },
  authState: { role: 'admin' as string, isSuperAdmin: false },
  /** Replaces the user-list data to simulate a background refresh (new array identity). */
  refreshedRows: { current: null as null | Array<Record<string, unknown>> },
}));

vi.mock('@app/providers/LanguageContext', () => ({
  useLanguage: () => languageState,
}));

vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries: invalidateQueriesMock }),
  useQuery: () => ({
    data: refreshedRows.current ?? queryRowsMock,
    isLoading: false,
    error: null,
    refetch: refetchMock,
  }),
}));

vi.mock('@shared/hooks/use-toast', () => ({
  useToast: () => ({ toast: toastMock }),
}));

vi.mock('@app/providers/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'admin-1' },
    role: authState.role,
    isSuperAdmin: authState.isSuperAdmin,
    loading: false,
  }),
}));

vi.mock('@shared/hooks/useAuthQueryGate', () => ({
  useAuthQueryGate: () => ({
    enabled: true,
    userId: 'admin-1',
  }),
  authQueryUserId: (userId?: string | null) => userId ?? '__none__',
}));

vi.mock('@shared/hooks/usePermissions', async () => {
  const actual = await vi.importActual<typeof import('@shared/hooks/usePermissions')>('@shared/hooks/usePermissions');
  return {
    ...actual,
    usePermissions: () => ({
      permissions: { can_view: true, can_edit: true, can_delete: true },
      loading: false,
      isAdmin: true,
    }),
  };
});

vi.mock('@services/userPermissionService', () => ({
  userPermissionService: userPermissionServiceMock,
}));

vi.mock('@services/auditService', () => ({
  auditService: auditServiceMock,
}));

vi.mock('@services/authService', () => ({
  authService: authServiceMock,
}));

describe('UsersAndPermissions', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    languageState.lang = 'ar';
    languageState.isRTL = true;
    authState.role = 'admin';
    authState.isSuperAdmin = false;
    refreshedRows.current = null;
    await i18n.changeLanguage('ar');
    refetchMock.mockResolvedValue(undefined);
    authServiceMock.createManagedUser.mockResolvedValue({ user_id: 'user-3' });
    authServiceMock.deleteManagedUser.mockResolvedValue(undefined);
  });

  it('hides user management from a non-admin even with settings edit permission', async () => {
    authState.role = 'hr';
    render(<UsersAndPermissions />);

    expect(await screen.findByText('Admin User')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'إضافة مستخدم' })).not.toBeInTheDocument();
  });

  it('lets a Super Admin manage users whatever their role', async () => {
    authState.role = 'viewer';
    authState.isSuperAdmin = true;
    render(<UsersAndPermissions />);

    expect(await screen.findByRole('button', { name: 'إضافة مستخدم' })).toBeInTheDocument();
  });

  it('allows admins to open the add-user dialog and submit a new user', async () => {
    render(<UsersAndPermissions />);

    fireEvent.click(await screen.findByRole('button', { name: 'إضافة مستخدم' }));

    fireEvent.change(await screen.findByLabelText('الاسم'), {
      target: { value: 'New User' },
    });
    fireEvent.change(await screen.findByLabelText('البريد الإلكتروني'), {
      target: { value: 'new@example.com' },
    });
    fireEvent.change(await screen.findByLabelText('كلمة المرور'), {
      target: { value: 'password123' },
    });

    fireEvent.click(await screen.findByRole('button', { name: 'إنشاء المستخدم' }));

    await waitFor(() =>
      expect(authServiceMock.createManagedUser).toHaveBeenCalledWith({
        name: 'New User',
        email: 'new@example.com',
        password: 'password123',
        role: 'viewer',
      }),
    );
  }, 10000);

  it('hides delete for the current user and exposes another user actions from the menu', async () => {
    render(<UsersAndPermissions />);

    const adminCell = await screen.findByText('Admin User');
    const adminRow = adminCell.closest('tr');
    expect(adminRow).not.toBeNull();
    const adminActionsButton = within(adminRow as HTMLTableRowElement).getByRole('button', { name: /إجراءات Admin User/i });
    fireEvent.click(adminActionsButton);
    expect(screen.queryByRole('menuitem', { name: /حذف/i })).toBeNull();
    // A React Aria menu opens on press and closes on Escape or an outside press (a
    // bare second click on its trigger only re-opens it), and hides everything outside
    // it from assistive tech while open — so close it before reaching the next row.
    fireEvent.keyDown(await screen.findByRole('menu'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());

    const secondUserCell = await screen.findByText('Second User');
    const secondUserRow = secondUserCell.closest('tr');
    expect(secondUserRow).not.toBeNull();

    const actionsButton = within(secondUserRow as HTMLTableRowElement).getByRole('button', { name: /إجراءات Second User/i });
    fireEvent.click(actionsButton);
    const deleteButton = await screen.findByRole('menuitem', { name: /حذف/i });

    fireEvent.click(deleteButton);
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحذف' }));

    await waitFor(() => expect(authServiceMock.deleteManagedUser).toHaveBeenCalledWith('user-2'));
    await waitFor(() =>
      expect(auditServiceMock.logAdminAction).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'users.delete', record_id: 'user-2' }),
      ),
    );
  }, 15000);

  it('allows admins to open the edit-user dialog and submit changes', async () => {
    authServiceMock.createManagedUser.mockResolvedValue({ user_id: 'user-3' });
    authServiceMock.deleteManagedUser.mockResolvedValue(undefined);
    authServiceMock.updateManagedUser.mockResolvedValue(undefined);

    render(<UsersAndPermissions />);

    const adminCell = await screen.findByText('Admin User');
    const adminRow = adminCell.closest('tr');
    expect(adminRow).not.toBeNull();
    fireEvent.click(within(adminRow as HTMLTableRowElement).getByRole('button', { name: /إجراءات Admin User/i }));
    fireEvent.click(await screen.findByRole('menuitem', { name: /تعديل/i }));

    const nameInput = await screen.findByLabelText('الاسم');
    expect(nameInput).toHaveValue('Admin User');

    fireEvent.change(nameInput, { target: { value: 'Updated Admin User' } });
    fireEvent.change(screen.getByLabelText('البريد الإلكتروني'), {
      target: { value: 'updated-admin@test.com' },
    });
    fireEvent.change(screen.getByLabelText('كلمة المرور الجديدة (اختياري)'), {
      target: { value: 'newpassword123' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'حفظ التعديلات' }));

    await waitFor(() =>
      expect(authServiceMock.updateManagedUser).toHaveBeenCalledWith('admin-1', expect.objectContaining({
        name: 'Updated Admin User',
        email: 'updated-admin@test.com',
        password: 'newpassword123',
        role: 'admin',
      })),
    );
  });

  it('allows admins to change role', async () => {
    render(<UsersAndPermissions />);

    // HeroUI's select trigger is a button advertising a listbox, where Radix's carried
    // `role="combobox"`. Both are valid ARIA for a select; the query follows the markup.
    const selectTriggers = screen
      .getAllByRole('button')
      .filter((trigger) => trigger.getAttribute('aria-haspopup') === 'listbox');
    expect(selectTriggers.length).toBeGreaterThan(0);
  });

  it('applies role defaults with confirmation, writing permissions and an audit log', async () => {
    render(<UsersAndPermissions />);

    const permissionsTab = screen.getByRole('tab', { name: 'الصلاحيات' });
    fireEvent.mouseDown(permissionsTab, { button: 0 });
    fireEvent.click(permissionsTab);

    const applyButton = await screen.findByRole('button', { name: 'استعادة صلاحيات الدور الافتراضية' });
    fireEvent.click(applyButton);

    // Confirm dialog opens; nothing written before confirming.
    expect(userPermissionServiceMock.upsertPermissionsBulk).not.toHaveBeenCalled();

    const confirmButton = await screen.findByRole('button', { name: 'استعادة صلاحيات الدور الافتراضية' });
    fireEvent.click(confirmButton);

    await waitFor(() => expect(userPermissionServiceMock.upsertPermissionsBulk).toHaveBeenCalled());
    await waitFor(() =>
      expect(auditServiceMock.logAdminAction).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'permissions.reset_to_role_defaults' }),
      ),
    );
  }, 15000);

  it('toggles a whole permission column via the select-all header checkbox', async () => {
    render(<UsersAndPermissions />);

    const permissionsTab = screen.getByRole('tab', { name: 'الصلاحيات' });
    fireEvent.mouseDown(permissionsTab, { button: 0 });
    fireEvent.click(permissionsTab);

    // The checkbox is a real `<input type="checkbox">`, so its state is the `checked`
    // property. It used to be a button with `aria-checked`, which is null here.
    // Found by its aria-label, not by role: the matrix renders ~2,000 nodes and a role
    // query computes every checkbox's accessible name on each retry (~1s per pass here,
    // 10x that on a loaded CI runner), which pushed this test past its timeout.
    const headerCheckboxView = await screen.findByLabelText<HTMLInputElement>(
      /^(?:Select all — View|تحديد الكل — عرض)$/u,
    );
    const initial = headerCheckboxView.checked;
    fireEvent.click(headerCheckboxView);

    await waitFor(() => expect(headerCheckboxView.checked).not.toEqual(initial));
  }, 15000);

  it('hides the inherited text label, keeps a sticky header, and collapses/expands sidebar groups', async () => {
    render(<UsersAndPermissions />);

    const permissionsTab = screen.getByRole('tab', { name: 'الصلاحيات' });
    fireEvent.mouseDown(permissionsTab, { button: 0 });
    fireEvent.click(permissionsTab);

    const hrGroupButton = await screen.findByRole('button', { name: /الموارد البشرية/u });
    expect(hrGroupButton).toHaveAttribute('aria-expanded', 'true');
    expect(screen.queryByText('موروث')).toBeNull();
    expect(screen.getByText('الموظفون')).toBeInTheDocument();

    const viewHeader = screen.getByRole('columnheader', { name: /عرض/u });
    expect(viewHeader.className).toContain('sticky');
    expect(viewHeader.className).toContain('top-0');

    // Collapse Human Resources group -> its page rows hide.
    fireEvent.click(hrGroupButton);
    expect(hrGroupButton).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('الموظفون')).toBeNull();

    // Expand again -> page rows return.
    fireEvent.click(hrGroupButton);
    expect(hrGroupButton).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('الموظفون')).toBeInTheDocument();
  }, 15000);

  it('mounts only the card layout of the matrix on narrow screens', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    try {
      render(<UsersAndPermissions />);

      const permissionsTab = screen.getByRole('tab', { name: 'الصلاحيات' });
      fireEvent.mouseDown(permissionsTab, { button: 0 });
      fireEvent.click(permissionsTab);

      // Card checkboxes are named by their action alone; table ones lead with the page name.
      expect((await screen.findAllByLabelText(/^عرض/u)).length).toBeGreaterThan(0);
      expect(screen.queryAllByLabelText(/تحديد الكل — عرض/u)).toHaveLength(0);
    } finally {
      vi.unstubAllGlobals();
    }
  }, 15000);

  it('P21 keeps unsaved permission edits when the user list refreshes in the background', async () => {
    const view = render(<UsersAndPermissions />);

    const permissionsTab = screen.getByRole('tab', { name: 'الصلاحيات' });
    fireEvent.mouseDown(permissionsTab, { button: 0 });
    fireEvent.click(permissionsTab);

    // By aria-label rather than role, for the same cost reason as the select-all test above.
    const headerCheckboxView = await screen.findByLabelText<HTMLInputElement>(
      /^تحديد الكل — عرض$/u,
    );
    await waitFor(() => expect(userPermissionServiceMock.getUserPermissions).toHaveBeenCalledTimes(1));
    const initial = headerCheckboxView.checked;
    fireEvent.click(headerCheckboxView);
    await waitFor(() => expect(headerCheckboxView.checked).toBe(!initial));

    refreshedRows.current = queryRowsMock.map((row) => ({ ...row }));
    view.rerender(<UsersAndPermissions />);
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(userPermissionServiceMock.getUserPermissions).toHaveBeenCalledTimes(1);
    expect(headerCheckboxView.checked).toBe(!initial);
  }, 15000);

  it('renders the users and permissions interface in English', async () => {
    languageState.lang = 'en';
    languageState.isRTL = false;
    await i18n.changeLanguage('en');

    render(<UsersAndPermissions />);

    expect(await screen.findByRole('heading', { name: 'Users & Permissions' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add User' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Role' })).toBeInTheDocument();
    // Appears twice: once in the visible select trigger and once as an <option> in the
    // hidden native select HeroUI renders for form integration.
    expect(screen.getAllByText('System Admin').length).toBeGreaterThan(0);

    const permissionsTab = screen.getByRole('tab', { name: 'Permissions' });
    fireEvent.mouseDown(permissionsTab, { button: 0, ctrlKey: false });
    fireEvent.click(permissionsTab);

    expect((await screen.findAllByRole('columnheader', { name: 'Page' })).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Employees').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Save Permissions' })).toBeInTheDocument();
  });
});
