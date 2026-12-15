import test from 'node:test';
import assert from 'node:assert/strict';

import {
  assertSalarySlipPayrollPermission,
  assertTelegramPermission,
  callerCanViewSalarySlipDetails,
} from './telegram.js';

function permissionClient({ salaries = {}, settings = {}, roles = [], isSuperAdmin = false }) {
  return {
    from(table) {
      if (table === 'profiles') {
        const builder = {
          select() { return builder; },
          eq() { return builder; },
          maybeSingle() {
            return Promise.resolve({ data: { is_super_admin: isSuperAdmin }, error: null });
          },
        };
        return builder;
      }
      if (table === 'user_permissions') {
        const filters = {};
        const builder = {
          select() { return builder; },
          eq(column, value) { filters[column] = value; return builder; },
          async maybeSingle() {
            const permission = filters.permission_key === 'salaries' ? salaries : settings;
            return { data: Object.keys(permission).length ? permission : null, error: null };
          },
        };
        return builder;
      }
      if (table === 'user_roles') {
        return { select() { return this; }, eq: async () => ({ data: roles.map((role) => ({ role })), error: null }) };
      }
      throw new Error(`Unexpected table ${table}`);
    },
  };
}

test('Payroll salary-slip send requires salaries.can_edit and an admin/finance role, not Settings access', async () => {
  const finance = permissionClient({ salaries: { can_view: true, can_edit: true }, settings: { can_view: false, can_edit: false }, roles: ['finance'] });
  await assert.doesNotReject(() => assertSalarySlipPayrollPermission(finance, 'u1', 'salary_slip_send_batch'));

  const settingsOnly = permissionClient({ salaries: { can_view: true, can_edit: false }, settings: { can_view: true, can_edit: true }, roles: ['finance'] });
  await assert.rejects(
    () => assertSalarySlipPayrollPermission(settingsOnly, 'u1', 'salary_slip_send_batch'),
    (error) => error.status === 403,
  );

  const operations = permissionClient({ salaries: { can_view: true, can_edit: true }, roles: ['operations'] });
  await assert.rejects(
    () => assertSalarySlipPayrollPermission(operations, 'u1', 'salary_slip_send_batch'),
    (error) => error.status === 403,
  );
});

test('Payroll row status is view-gated while resend is edit-gated', async () => {
  const viewer = permissionClient({ salaries: { can_view: true, can_edit: false }, roles: ['finance'] });
  await assert.doesNotReject(() => assertSalarySlipPayrollPermission(viewer, 'u1', 'salary_slip_payroll_status'));
  await assert.rejects(
    () => assertSalarySlipPayrollPermission(viewer, 'u1', 'salary_slip_resend'),
    (error) => error.status === 403,
  );
});

test('salary-slip delivery details require server-side Payroll view permission and role', async () => {
  const financeViewer = permissionClient({ salaries: { can_view: true, can_edit: false }, roles: ['finance'] });
  await assert.doesNotReject(() => assertSalarySlipPayrollPermission(financeViewer, 'u1', 'salary_slip_delivery_log'));

  const operationsViewer = permissionClient({ salaries: { can_view: true, can_edit: true }, roles: ['operations'] });
  await assert.rejects(
    () => assertSalarySlipPayrollPermission(operationsViewer, 'u1', 'salary_slip_delivery_log'),
    (error) => error.status === 403,
  );
});

test('generic Telegram history reveals salary-slip identity only with Payroll permission and role', async () => {
  const financeWithoutPayrollView = permissionClient({
    salaries: { can_view: false, can_edit: false },
    settings: { can_view: true, can_edit: false },
    roles: ['finance'],
  });
  assert.equal(
    await callerCanViewSalarySlipDetails(financeWithoutPayrollView, 'u1'),
    false,
  );

  const authorizedFinance = permissionClient({
    salaries: { can_view: true, can_edit: false },
    settings: { can_view: true, can_edit: false },
    roles: ['finance'],
  });
  assert.equal(await callerCanViewSalarySlipDetails(authorizedFinance, 'u1'), true);
});

test('Super Admin passes standard assertTelegramPermission without explicit user_permissions row', async () => {
  const superAdmin = permissionClient({ settings: {}, roles: [], isSuperAdmin: true });
  await assert.doesNotReject(() => assertTelegramPermission(superAdmin, 'sa-1', 'get_settings'));
  await assert.doesNotReject(() => assertTelegramPermission(superAdmin, 'sa-1', 'broadcast'));
});
