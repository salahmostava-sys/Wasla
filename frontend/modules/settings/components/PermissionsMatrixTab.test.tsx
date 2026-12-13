import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '@app/providers/LanguageContext';
import { DEFAULT_PERMISSIONS, type PagePermission } from '@shared/constants/permissionDefaults';
import { PERMISSION_PAGE_ENTRIES } from '@shared/constants/permissionPages';
import { PERMISSION_GROUPS, type UserRow } from '@modules/settings/lib/usersAndPermissions';
import { PermissionsMatrixTab } from './PermissionsMatrixTab';

const opsUser: UserRow = {
  id: 'u-ops',
  name: 'طارق العمليات',
  email: 'ops@wasla.test',
  isActive: true,
  isSuperAdmin: false,
  role: 'operations',
};

function buildOpsMatrix(overrides: Partial<Record<string, Partial<PagePermission>>> = {}): Record<string, PagePermission> {
  const defaults = DEFAULT_PERMISSIONS.operations;
  const matrix: Record<string, PagePermission> = {};
  for (const entry of PERMISSION_PAGE_ENTRIES) {
    const base = defaults[entry.key] ?? {
      can_view: false,
      can_edit: false,
      can_delete: false,
      can_approve: false,
      can_pay: false,
    };
    matrix[entry.key] = { ...base, ...overrides[entry.key] };
  }
  return matrix;
}

function renderMatrix(props: Partial<React.ComponentProps<typeof PermissionsMatrixTab>> = {}) {
  const onSetCell = vi.fn();
  const onSetColumn = vi.fn();
  const onSave = vi.fn();
  const matrix = props.matrix ?? buildOpsMatrix();

  const view = render(
    <LanguageProvider>
      <PermissionsMatrixTab
        users={[opsUser]}
        selectedUser={opsUser}
        matrix={matrix}
        loading={false}
        saving={false}
        applyingDefaults={false}
        canEdit={true}
        isDirty={false}
        onSelectUser={vi.fn()}
        onApplyDefaults={vi.fn()}
        onSave={onSave}
        onCancel={vi.fn()}
        onSetColumn={onSetColumn}
        onSetCell={onSetCell}
        isColumnChecked={() => false}
        {...props}
      />
    </LanguageProvider>,
  );

  return { ...view, onSetCell, onSetColumn, onSave };
}

describe('PermissionsMatrixTab', () => {
  it('renders every sidebar category, keeps sticky action headers, and omits the legacy inherited label', () => {
    const { container } = renderMatrix({
      matrix: buildOpsMatrix({ salaries: { can_view: true } }),
    });

    const headers = [...container.querySelectorAll('thead th')];
    expect(headers.length).toBe(6);
    for (const th of headers) {
      expect(th.className).toContain('sticky');
      expect(th.className).toContain('top-0');
    }

    const groupButtons = screen.getAllByRole('button', { expanded: true });
    expect(groupButtons).toHaveLength(PERMISSION_GROUPS.length);
    expect(screen.queryByText('موروث')).not.toBeInTheDocument();
  });

  it('collapses and expands a single category and all categories via the toggle button', () => {
    renderMatrix();

    expect(screen.getByText('السلف ومخالفات الإقامة')).toBeInTheDocument();
    const financeToggle = screen.getByRole('button', { name: /المالية/ });
    fireEvent.click(financeToggle);
    expect(financeToggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('السلف ومخالفات الإقامة')).not.toBeInTheDocument();

    fireEvent.click(financeToggle);
    expect(financeToggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('السلف ومخالفات الإقامة')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'طي الكل' }));
    expect(screen.queryByText('السلف ومخالفات الإقامة')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'فتح الكل' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'فتح الكل' }));
    expect(screen.getByText('السلف ومخالفات الإقامة')).toBeInTheDocument();
  });

  it('invokes cell and column handlers when checkboxes are toggled', () => {
    const { onSetCell, onSetColumn } = renderMatrix();

    fireEvent.click(screen.getByRole('checkbox', { name: /الموظفون — تعديل/ }));
    expect(onSetCell).toHaveBeenCalledWith('employees', 'can_edit', expect.any(Boolean));

    fireEvent.click(screen.getByRole('checkbox', { name: /تحديد الكل — عرض/ }));
    expect(onSetColumn).toHaveBeenCalledWith('can_view', true);
  });

  it('shows the empty placeholder when no user is selected', () => {
    renderMatrix({ users: [], selectedUser: null });
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});
