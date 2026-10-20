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

// A settings delegate (non-admin) must not take over an account that already holds a
// privileged role: no password reset, email change, deletion or session revocation.
test('settings delegate cannot modify accounts that hold privileged roles', async () => {
  const originalAuth = api.requireAuth;
  const originalAdmin = api.getAdminClient;
  let targetRole = 'finance';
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
      { action: 'update_password', user_id: target, password: 'new-password-1' },
      { action: 'update_user', user_id: target, email: 'takeover@example.test' },
      { action: 'delete_user', user_id: target },
      { action: 'revoke_session', user_id: target },
    ];
    for (const role of ['finance', 'hr', 'admin']) {
      targetRole = role;
      for (const body of attempts) {
        const response = await invoke(body);
        assert.equal(response.code, 403, `${body.action} on a ${role} account must require an admin`);
      }
    }
    assert.deepEqual(mutations, [], 'no privileged account may be mutated by a delegate');

    targetRole = 'viewer';
    assert.equal((await invoke(attempts[0])).code, 200, 'regular accounts remain manageable');
    assert.deepEqual(mutations, ['updateUserById']);
  } finally {
    api.requireAuth = originalAuth;
    api.getAdminClient = originalAdmin;
  }
});
