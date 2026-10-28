import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const api = require('../../../api/_lib.js');
const actor = '82000000-0000-4000-8000-000000000005';
const target = '82000000-0000-4000-8000-000000000004';

function query(result) {
  return {
    select() { return this; },
    eq() { return this; },
    maybeSingle: async () => result,
    then(resolve, reject) { return Promise.resolve(result).then(resolve, reject); },
  };
}

// An admin manages users only while their effective settings edit permission
// holds: an explicit row is authoritative, and without one the admin role
// template grants it.
test('admin user management follows the effective settings edit permission', async () => {
  const originalAuth = api.requireAuth;
  const originalAdmin = api.getAdminClient;
  const changes = [];
  let callerRole = 'admin';
  let settingsRow = null;
  api.requireAuth = async () => ({
    user: { id: actor },
    callerClient: {
      from(table) {
        if (table === 'profiles') return query({ data: { is_super_admin: false }, error: null });
        if (table === 'user_roles') return query({ data: [{ role: callerRole }], error: null });
        if (table === 'user_permissions') return query({ data: settingsRow, error: null });
        throw new Error(`Unexpected table: ${table}`);
      },
    },
  });
  api.getAdminClient = () => ({
    rpc: async () => ({ data: [{ allowed: true }], error: null }),
    from(table) {
      if (table === 'profiles') return query({ data: { is_super_admin: false }, error: null });
      if (table === 'user_roles') return {
        ...query({ data: [{ role: 'viewer' }], error: null }),
        update(value) { changes.push(value); return { eq: () => ({ select: async () => ({ data: [{ id: 1 }], error: null }) }) }; },
      };
      throw new Error(`Unexpected table: ${table}`);
    },
  });
  try {
    const { adminUpdateUserHandler } = await import('../domains/admin.js?role-assignment-test');
    const invoke = async () => {
      const res = { code: 200, setHeader() {}, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
      await adminUpdateUserHandler({ body: { action: 'update_user', user_id: target, role: 'operations' } }, res);
      return res;
    };

    settingsRow = { can_edit: false };
    assert.equal((await invoke()).code, 403, 'an explicit settings edit denial removes user management from an admin');

    settingsRow = null;
    assert.equal((await invoke()).code, 200, 'the admin role template grants settings edit when no row exists');

    settingsRow = { can_edit: true };
    assert.equal((await invoke()).code, 200, 'an explicit settings edit grant keeps admin user management');

    callerRole = 'hr';
    assert.equal((await invoke()).code, 403, 'settings edit without the admin role manages nobody');

    assert.deepEqual(changes, [{ role: 'operations' }, { role: 'operations' }]);
  } finally {
    api.requireAuth = originalAuth;
    api.getAdminClient = originalAdmin;
  }
});
