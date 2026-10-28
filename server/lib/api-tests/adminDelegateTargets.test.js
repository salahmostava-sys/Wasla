import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const api = require('../../../api/_lib.js');
const actor = '83000000-0000-4000-8000-000000000005';
const target = '83000000-0000-4000-8000-000000000004';

function query(result) {
  return {
    select() { return this; },
    eq() { return this; },
    maybeSingle: async () => result,
    then(resolve, reject) { return Promise.resolve(result).then(resolve, reject); },
  };
}

// Settings edit without the admin role no longer delegates user management:
// such a caller may not create, edit, reset, delete or sign out any account.
test('settings editor without the admin role manages no account', async () => {
  const originalAuth = api.requireAuth;
  const originalAdmin = api.getAdminClient;
  let targetRole = 'viewer';
  const mutations = [];
  api.requireAuth = async () => ({
    user: { id: actor },
    callerClient: {
      from(table) {
        if (table === 'profiles') return query({ data: { is_super_admin: false }, error: null });
        if (table === 'user_roles') return query({ data: [{ role: 'operations' }], error: null });
        if (table === 'user_permissions') return query({ data: { can_edit: true }, error: null });
        throw new Error(`Unexpected table: ${table}`);
      },
    },
  });
  api.getAdminClient = () => ({
    rpc: async (name) => {
      if (name === 'enforce_rate_limit') return { data: [{ allowed: true }], error: null };
      mutations.push(name);
      return { data: null, error: null };
    },
    auth: { admin: {
      createUser: async () => { mutations.push('createUser'); return { data: { user: { id: target } }, error: null }; },
      updateUserById: async () => { mutations.push('updateUserById'); return { error: null }; },
      deleteUser: async () => { mutations.push('deleteUser'); return { error: null }; },
    } },
    from(table) {
      if (table === 'profiles') return {
        ...query({ data: { is_super_admin: false }, error: null }),
        update() { mutations.push('profiles.update'); return { eq: async () => ({ error: null }) }; },
      };
      if (table === 'user_roles') return query({ data: [{ role: targetRole }], error: null });
      throw new Error(`Unexpected table: ${table}`);
    },
  });
  try {
    const { adminUpdateUserHandler } = await import('../domains/admin.js?delegate-target-test');
    const invoke = async (body) => {
      const res = { code: 200, setHeader() {}, status(code) { this.code = code; return this; }, json(payload) { this.body = payload; return this; } };
      await adminUpdateUserHandler({ body }, res);
      return res;
    };
    const attempts = [
      { action: 'create_user', email: 'new@example.test', password: 'new-password-1', name: 'New', role: 'viewer' },
      { action: 'update_password', user_id: target, password: 'new-password-1' },
      { action: 'update_user', user_id: target, email: 'takeover@example.test' },
      { action: 'update_user', user_id: target, role: 'operations' },
      { action: 'delete_user', user_id: target },
      { action: 'revoke_session', user_id: target },
    ];
    for (const role of ['viewer', 'operations', 'finance', 'hr', 'admin']) {
      targetRole = role;
      for (const body of attempts) {
        const response = await invoke(body);
        assert.equal(response.code, 403, `${body.action} on a ${role} account must require an admin`);
      }
    }
    assert.deepEqual(mutations, [], 'a non-admin caller may not mutate any account');
  } finally {
    api.requireAuth = originalAuth;
    api.getAdminClient = originalAdmin;
  }
});
