import { describe, expect, it } from 'vitest';
import { routesManifest, toPagePermissionKey } from '@app/routesManifest';
import { PERMISSION_PAGE_ENTRIES } from '@shared/constants/permissionPages';
import {
  PERMISSION_GROUPS,
  buildApplyDefaultsMessage,
  buildRoleChangeMessage,
  cloneMatrix,
  computeCustomPermissionUserIds,
  countActiveSuperAdmins,
  countGroupViewEnabled,
  filterUserRows,
  getCellOverrideState,
  getDirection,
  getPermissionPageLabel,
  getPermissionPageNote,
  getSearchClasses,
  isPermissionFieldApplicable,
  matricesEqual,
  mergeProfilesWithRoles,
  mergeMatrix,
  permissionRowDiffersFromRole,
  validateUserForm,
  type UserRow,
} from './usersAndPermissions';

describe('mergeProfilesWithRoles', () => {
  it('matches explicit roles and defaults missing role records to viewer', () => {
    const rows = mergeProfilesWithRoles(
      [
        { id: 'admin-user', name: 'Admin', email: 'admin@example.com', is_active: true },
        { id: 'new-user', name: null, email: null, is_active: null },
      ],
      [{ user_id: 'admin-user', role: 'admin' }],
    );

    expect(rows).toEqual([
      { id: 'admin-user', name: 'Admin', email: 'admin@example.com', isActive: true, isSuperAdmin: false, role: 'admin' },
      { id: 'new-user', name: '', email: null, isActive: true, isSuperAdmin: false, role: 'viewer' },
    ]);
  });
});

/** Mimics react-i18next's t(): looks a key up in a small fixed dictionary and
 * substitutes {{var}} placeholders, close enough to exercise these builders. */
const t = ((key: string, vars?: Record<string, unknown>) => {
  const dict: Record<string, string> = {
    admin: 'مدير',
    viewer: 'مشاهد',
    unnamedUser: 'مستخدم بلا اسم',
    changeRoleConfirm: 'تغيير الدور إلى {{role}} للمستخدم {{name}}؟',
    applyRoleDefaultsConfirm: 'تطبيق صلاحيات {{role}} الافتراضية على {{name}}؟',
    nameRequired: 'الاسم مطلوب',
    invalidEmail: 'بريد إلكتروني غير صالح',
    passwordMinimum: 'كلمة المرور 8 أحرف على الأقل',
  };
  let out = dict[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) out = out.replace(`{{${k}}}`, String(v));
  }
  return out;
}) as never;

const user = (overrides: Partial<UserRow> = {}): UserRow => ({
  id: 'u1',
  name: 'Ahmed',
  email: 'ahmed@example.com',
  isActive: true,
  isSuperAdmin: false,
  role: 'viewer',
  ...overrides,
});

describe('countActiveSuperAdmins', () => {
  it('counts only active super admins', () => {
    expect(countActiveSuperAdmins([
      user({ id: '1', isSuperAdmin: true, isActive: true }),
      user({ id: '2', isSuperAdmin: true, isActive: false }),
      user({ id: '3', isSuperAdmin: false, isActive: true }),
    ])).toBe(1);
  });
});

describe('isPermissionFieldApplicable', () => {
  it('shows approval on salaries, leaves, and letters, and payment on salaries only', () => {
    expect(isPermissionFieldApplicable('orders', 'can_approve')).toBe(false);
    expect(isPermissionFieldApplicable('salaries', 'can_approve')).toBe(true);
    expect(isPermissionFieldApplicable('leaves', 'can_approve')).toBe(true);
    expect(isPermissionFieldApplicable('letters', 'can_approve')).toBe(true);
    expect(isPermissionFieldApplicable('orders', 'can_pay')).toBe(false);
    expect(isPermissionFieldApplicable('salaries', 'can_pay')).toBe(true);
    expect(isPermissionFieldApplicable('leaves', 'can_pay')).toBe(false);
    expect(isPermissionFieldApplicable('letters', 'can_pay')).toBe(false);
  });

  it('shows every other field on every page', () => {
    for (const field of ['can_view', 'can_edit', 'can_delete'] as const) {
      expect(isPermissionFieldApplicable('orders', field)).toBe(true);
      expect(isPermissionFieldApplicable('salaries', field)).toBe(true);
    }
  });
});

describe('getSearchClasses', () => {
  it('anchors the search icon to the right and pads the input on the right in RTL', () => {
    const classes = getSearchClasses(true);
    expect(classes.icon).toContain('right-3');
    expect(classes.icon).not.toContain('left-3');
    expect(classes.input).toBe('pr-9');
  });

  it('anchors to the left in LTR', () => {
    const classes = getSearchClasses(false);
    expect(classes.icon).toContain('left-3');
    expect(classes.input).toBe('pl-9');
  });
});

describe('getDirection', () => {
  it('maps isRTL to the dir attribute value', () => {
    expect(getDirection(true)).toBe('rtl');
    expect(getDirection(false)).toBe('ltr');
  });
});

describe('getPermissionPageLabel', () => {
  const entry = PERMISSION_PAGE_ENTRIES[0];

  it('returns the Arabic label for ar', () => {
    expect(getPermissionPageLabel(entry, 'ar')).toBe(entry.labelAr);
  });

  it('returns the English label for any other language', () => {
    expect(getPermissionPageLabel(entry, 'en')).toBe(entry.labelEn);
  });
});

describe('buildRoleChangeMessage', () => {
  it('returns an empty string when there is no target', () => {
    expect(buildRoleChangeMessage(t, null)).toBe('');
  });

  it('names the new role and the user', () => {
    const msg = buildRoleChangeMessage(t, { user: user({ name: 'Sara' }), newRole: 'admin' });
    expect(msg).toBe('تغيير الدور إلى مدير للمستخدم Sara؟');
  });

  it('falls back to the "unnamed user" label when the name is blank', () => {
    const msg = buildRoleChangeMessage(t, { user: user({ name: '' }), newRole: 'admin' });
    expect(msg).toContain('مستخدم بلا اسم');
  });
});

describe('buildApplyDefaultsMessage', () => {
  it('returns an empty string when there is no user', () => {
    expect(buildApplyDefaultsMessage(t, null)).toBe('');
  });

  it('names the user\'s current role and name', () => {
    const msg = buildApplyDefaultsMessage(t, user({ name: 'Sara', role: 'admin' }));
    expect(msg).toBe('تطبيق صلاحيات مدير الافتراضية على Sara؟');
  });
});

describe('validateUserForm', () => {
  it('requires a name', () => {
    expect(validateUserForm(t, '', 'a@b.com', 'longenough')).toBe('الاسم مطلوب');
  });

  it('requires an @ in the email', () => {
    expect(validateUserForm(t, 'Ahmed', 'not-an-email', 'longenough')).toBe('بريد إلكتروني غير صالح');
  });

  it('requires the password to be at least 8 characters when one is given', () => {
    expect(validateUserForm(t, 'Ahmed', 'a@b.com', 'short')).toBe('كلمة المرور 8 أحرف على الأقل');
  });

  it('skips the password check entirely when no password is passed (edit-without-reset)', () => {
    expect(validateUserForm(t, 'Ahmed', 'a@b.com', undefined)).toBeNull();
  });

  it('rejects an empty-string password the same as a too-short one', () => {
    // Distinguishing "" from undefined matters: edit forms pass '' to mean
    // "field touched but left blank", which must still fail length validation.
    expect(validateUserForm(t, 'Ahmed', 'a@b.com', '')).toBe('كلمة المرور 8 أحرف على الأقل');
  });

  it('passes with a valid name, email and password', () => {
    expect(validateUserForm(t, 'Ahmed', 'a@b.com', 'longenough')).toBeNull();
  });
});

describe('getCellOverrideState', () => {
  it('marks inherited when effective value matches role default', () => {
    expect(getCellOverrideState('hr', true, 'employees', 'can_view')).toBe('inherited');
    expect(getCellOverrideState('operations', false, 'salaries', 'can_view')).toBe('inherited');
  });

  it('marks custom_allow when user extends beyond role default', () => {
    expect(getCellOverrideState('operations', true, 'salaries', 'can_view')).toBe('custom_allow');
  });

  it('marks custom_deny when user is restricted below role default', () => {
    expect(getCellOverrideState('hr', false, 'salaries', 'can_view')).toBe('custom_deny');
  });
});

describe('permissionRowDiffersFromRole', () => {
  it('detects a deny override on a role-allowed page', () => {
    expect(
      permissionRowDiffersFromRole('hr', {
        permission_key: 'salaries',
        can_view: false,
        can_edit: false,
        can_delete: false,
        can_approve: false,
        can_pay: false,
      }),
    ).toBe(true);
  });

  it('treats rows matching role defaults as non-custom', () => {
    expect(
      permissionRowDiffersFromRole('hr', {
        permission_key: 'employees',
        can_view: true,
        can_edit: true,
        can_delete: false,
        can_approve: false,
        can_pay: false,
      }),
    ).toBe(false);
  });
});

describe('computeCustomPermissionUserIds', () => {
  it('flags users with any row that differs from their role template', () => {
    const users: UserRow[] = [
      user({ id: 'hr-1', role: 'hr' }),
      user({ id: 'ops-1', role: 'operations' }),
    ];
    const ids = computeCustomPermissionUserIds(users, [
      {
        user_id: 'hr-1',
        permission_key: 'salaries',
        can_view: false,
        can_edit: false,
        can_delete: false,
        can_approve: false,
        can_pay: false,
      },
      {
        user_id: 'ops-1',
        permission_key: 'vehicles',
        can_view: true,
        can_edit: true,
        can_delete: false,
        can_approve: false,
        can_pay: false,
      },
    ]);
    expect(ids.has('hr-1')).toBe(true);
    expect(ids.has('ops-1')).toBe(false);
  });
});

describe('filterUserRows', () => {
  const sample: UserRow[] = [
    user({ id: '1', name: 'Ahmed Ali', email: 'ahmed@example.com', role: 'hr', isActive: true }),
    user({ id: '2', name: 'Sara', email: 'sara@example.com', role: 'operations', isActive: false }),
  ];

  it('filters by role and active state', () => {
    expect(filterUserRows(sample, '', 'hr', 'all')).toHaveLength(1);
    expect(filterUserRows(sample, '', 'all', 'inactive')).toHaveLength(1);
  });

  it('filters by search query', () => {
    expect(filterUserRows(sample, 'ahmed', 'all', 'all')).toHaveLength(1);
  });
});

describe('matricesEqual and cloneMatrix', () => {
  it('detects dirty matrices and clones safely', () => {
    const base = mergeMatrix([]);
    const copy = cloneMatrix(base);
    expect(matricesEqual(base, copy)).toBe(true);
    copy.employees.can_view = true;
    expect(matricesEqual(base, copy)).toBe(false);
  });
});

const EMPTY_PAGE = { can_view: false, can_edit: false, can_delete: false, can_approve: false, can_pay: false };

describe('mergeMatrix', () => {
  it('shows a page without a saved row as denied, not as the role default', () => {
    const matrix = mergeMatrix([]);
    for (const { key } of PERMISSION_PAGE_ENTRIES) {
      expect(matrix[key]).toEqual(EMPTY_PAGE);
    }
  });

  it('marks a missing row on a role-granted page as differing from the role default', () => {
    const matrix = mergeMatrix([]);
    expect(getCellOverrideState('admin', matrix.settings.can_edit, 'settings', 'can_edit')).toBe('custom_deny');
    expect(getCellOverrideState('hr', Boolean(matrix.leaves.can_approve), 'leaves', 'can_approve')).toBe('custom_deny');
    expect(getCellOverrideState('viewer', matrix.salaries.can_view, 'salaries', 'can_view')).toBe('inherited');
  });

  it('an untouched matrix of a user without rows grants nothing when saved', () => {
    const matrix = mergeMatrix([]);
    expect(Object.values(matrix).some((page) => Object.values(page).some(Boolean))).toBe(false);
  });

  it('uses the saved row when one exists', () => {
    const matrix = mergeMatrix([
      { permission_key: 'orders', can_view: true, can_edit: true, can_delete: true, can_approve: false, can_pay: false },
    ]);
    expect(matrix.orders).toEqual({ can_view: true, can_edit: true, can_delete: true, can_approve: false, can_pay: false });
    expect(matrix.employees).toEqual(EMPTY_PAGE);
  });

  it('forces can_approve to false outside salaries even if a stale saved row carries it', () => {
    const matrix = mergeMatrix([
      { permission_key: 'orders', can_view: true, can_edit: true, can_delete: true, can_approve: true, can_pay: true },
    ]);
    expect(matrix.orders.can_approve).toBe(false);
    expect(matrix.orders.can_pay).toBe(false);
  });

  it('keeps can_approve true on salaries when the saved row grants it', () => {
    const matrix = mergeMatrix([
      { permission_key: 'salaries', can_view: true, can_edit: true, can_delete: true, can_approve: true, can_pay: true },
    ]);
    expect(matrix.salaries.can_approve).toBe(true);
    expect(matrix.salaries.can_pay).toBe(true);
  });

  it('keeps leave approval from the saved row but never leave payment', () => {
    const matrix = mergeMatrix([
      { permission_key: 'leaves', can_view: true, can_edit: true, can_delete: false, can_approve: true, can_pay: true },
    ]);
    expect(matrix.leaves.can_approve).toBe(true);
    expect(matrix.leaves.can_pay).toBe(false);
  });
});

describe('PERMISSION_GROUPS alignment with sidebar', () => {
  it('assigns every permission page entry to exactly one group matching routesManifest', () => {
    const allGroupedKeys = PERMISSION_GROUPS.flatMap((group) => group.keys);
    expect(allGroupedKeys.length).toBe(PERMISSION_PAGE_ENTRIES.length);
    expect(new Set(allGroupedKeys).size).toBe(PERMISSION_PAGE_ENTRIES.length);

    const groupByKey = new Map(
      PERMISSION_GROUPS.flatMap((group) => group.keys.map((key) => [key, group.id] as const)),
    );

    for (const route of routesManifest) {
      const key = toPagePermissionKey(route.permission);
      if (!key || route.id === 'telegram') continue;
      expect(groupByKey.get(key)).toBe(route.group);
    }
  });

  it('counts enabled view permissions per group and returns localized page notes', () => {
    const matrix = mergeMatrix([
      { permission_key: 'orders', can_view: true, can_edit: false, can_delete: false, can_approve: false, can_pay: false },
      { permission_key: 'wallet', can_view: true, can_edit: false, can_delete: false, can_approve: false, can_pay: false },
    ]);
    expect(countGroupViewEnabled(['orders', 'wallet', 'fuel', 'employee_tiers'], matrix)).toBe(2);

    const walletEntry = PERMISSION_PAGE_ENTRIES.find((entry) => entry.key === 'wallet')!;
    expect(getPermissionPageNote(walletEntry, 'ar')).toBe(walletEntry.noteAr);
    expect(getPermissionPageNote(walletEntry, 'en')).toBe(walletEntry.noteEn);
  });
});
