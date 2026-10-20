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

test('settings delegate cannot grant privileged roles or change their own role', async () => {
  const originalAuth = api.requireAuth;
  const originalAdmin = api.getAdminClient;
  const changes = [];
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
    const invoke = async (user_id, role) => {
      const res = { code: 200, setHeader() {}, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
      await adminUpdateUserHandler({ body: { action: 'update_user', user_id, role } }, res);
      return res;
    };
    for (const role of ['admin', 'finance', 'hr']) {
      const response = await invoke(target, role);
      assert.equal(response.code, 403, `${role} must require an admin`);
    }
    assert.equal((await invoke(actor, 'operations')).code, 403);
    assert.equal((await invoke(target, 'operations')).code, 200);
    assert.deepEqual(changes, [{ role: 'operations' }]);
  } finally {
    api.requireAuth = originalAuth;
    api.getAdminClient = originalAdmin;
  }
});
