import { describe, expect, it } from 'vitest';
import { PERMISSION_PAGE_ENTRIES } from '@shared/constants/permissionPages';
import type { AppRole } from '@shared/hooks/usePermissions';
import {
  buildApplyDefaultsMessage,
  buildRoleChangeMessage,
  getDirection,
  getPermissionPageLabel,
  getSearchClasses,
  isPermissionFieldApplicable,
  mergeProfilesWithRoles,
  mergeMatrix,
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
      { id: 'admin-user', name: 'Admin', email: 'admin@example.com', isActive: true, role: 'admin' },
      { id: 'new-user', name: '', email: null, isActive: true, role: 'viewer' },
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
  role: 'viewer',
  ...overrides,
});

describe('isPermissionFieldApplicable', () => {
  it('hides can_approve on every page except salaries', () => {
    expect(isPermissionFieldApplicable('orders', 'can_approve')).toBe(false);
    expect(isPermissionFieldApplicable('salaries', 'can_approve')).toBe(true);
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

describe('mergeMatrix', () => {
  it('falls back to the role defaults for a page with no saved row', () => {
    const matrix = mergeMatrix('viewer', []);
    for (const { key } of PERMISSION_PAGE_ENTRIES) {
      expect(matrix[key]).toBeDefined();
    }
  });

  it('uses the saved row over the role default when one exists', () => {
    const matrix = mergeMatrix('viewer', [
      { permission_key: 'orders', can_view: true, can_edit: true, can_delete: true, can_approve: false },
    ]);
    expect(matrix.orders).toEqual({ can_view: true, can_edit: true, can_delete: true, can_approve: false });
  });

  it('forces can_approve to false outside salaries even if a stale saved row carries it', () => {
    const matrix = mergeMatrix('admin', [
      { permission_key: 'orders', can_view: true, can_edit: true, can_delete: true, can_approve: true },
    ]);
    expect(matrix.orders.can_approve).toBe(false);
  });

  it('keeps can_approve true on salaries when the saved row grants it', () => {
    const matrix = mergeMatrix('admin', [
      { permission_key: 'salaries', can_view: true, can_edit: true, can_delete: true, can_approve: true },
    ]);
    expect(matrix.salaries.can_approve).toBe(true);
  });

  it('falls back to viewer defaults for an unrecognised role', () => {
    const matrix = mergeMatrix('made-up-role' as AppRole, []);
    const viewerMatrix = mergeMatrix('viewer', []);
    expect(matrix).toEqual(viewerMatrix);
  });
});
