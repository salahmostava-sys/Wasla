import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const api = require('../../../api/_lib.js');
const actor = '84000000-0000-4000-8000-000000000005';
const otherAdmin = '84000000-0000-4000-8000-000000000004';
const operator = '84000000-0000-4000-8000-000000000003';

let harnessRuns = 0;

function query(result) {
  return {
    select() { return this; },
    eq() { return this; },
    maybeSingle: async () => result,
    then(resolve, reject) { return Promise.resolve(result).then(resolve, reject); },
  };
}

// The admin role is Super Admin's to grant and to manage, as the user_roles RLS
// policies already say. The service-role writes in admin.js bypass those
// policies, so the handler has to enforce the same rule itself.
async function withHarness(isSuperAdmin, run) {
  const originalAuth = api.requireAuth;
  const originalAdmin = api.getAdminClient;
  const mutations = [];
  const targetRoles = { [actor]: 'admin', [otherAdmin]: 'admin', [operator]: 'operations' };
  api.requireAuth = async () => ({
    user: { id: actor },
    callerClient: {
      from(table) {
        if (table === 'profiles') return query({ data: { is_super_admin: isSuperAdmin }, error: null });
        if (table === 'user_roles') return query({ data: [{ role: 'admin' }], error: null });
        if (table === 'user_permissions') return query({ data: { can_edit: true }, error: null });
        throw new Error(`Unexpected table: ${table}`);
      },
    },
  });
  api.getAdminClient = () => {
    let roleTarget = null;
    return {
      rpc: async (name) => {
        if (name === 'enforce_rate_limit') return { data: [{ allowed: true }], error: null };
        mutations.push(name);
        return { data: null, error: null };
      },
      auth: { admin: {
        createUser: async () => { mutations.push('createUser'); return { data: { user: { id: operator } }, error: null }; },
        updateUserById: async () => { mutations.push('updateUserById'); return { error: null }; },
        deleteUser: async () => { mutations.push('deleteUser'); return { error: null }; },
      } },
      from(table) {
        if (table === 'profiles') return {
          ...query({ data: { is_super_admin: false }, error: null }),
          update() { mutations.push('profiles.update'); return { eq: async () => ({ error: null }) }; },
        };
        if (table === 'user_roles') return {
          select() { return this; },
          eq(_column, value) { roleTarget = value; return this; },
          then(resolve, reject) {
            return Promise.resolve({ data: [{ role: targetRoles[roleTarget] ?? 'viewer' }], error: null }).then(resolve, reject);
          },
          delete() { mutations.push('user_roles.delete'); return { eq: async () => ({ error: null }) }; },
          insert() { mutations.push('user_roles.insert'); return Promise.resolve({ error: null }); },
          update() { mutations.push('user_roles.update'); return { eq: () => ({ select: async () => ({ data: [{ id: 1 }], error: null }) }) }; },
        };
        throw new Error(`Unexpected table: ${table}`);
      },
    };
  };
  try {
    const { adminUpdateUserHandler } = await import(`../domains/admin.js?target-protection-test-${harnessRuns += 1}`);
    const invoke = async (body) => {
      const res = { code: 200, setHeader() {}, status(code) { this.code = code; return this; }, json(payload) { this.body = payload; return this; } };
      await adminUpdateUserHandler({ body }, res);
      return res;
    };
    await run(invoke, mutations);
  } finally {
    api.requireAuth = originalAuth;
    api.getAdminClient = originalAdmin;
  }
}

// create_user carries no user_id, so the refusal must not depend on it.
test('a settings admin who is not Super Admin cannot create an admin', async () => {
  await withHarness(false, async (invoke, mutations) => {
    const res = await invoke({ action: 'create_user', email: 'a@example.test', password: 'long-password-1', name: 'A', role: 'admin' });
    assert.equal(res.code, 403);
    assert.match(res.body.error, /^Only Super Admin can /u);
    assert.deepEqual(mutations, []);
  });
});

test('a settings admin cannot grant the admin role to another account', async () => {
  await withHarness(false, async (invoke, mutations) => {
    const res = await invoke({ action: 'update_user', user_id: operator, role: 'admin' });
    assert.equal(res.code, 403);
    assert.match(res.body.error, /^Only Super Admin can /u);
    assert.deepEqual(mutations, []);
  });
});

test('a settings admin cannot change, reset, sign out or delete another admin', async () => {
  await withHarness(false, async (invoke, mutations) => {
    const attempts = [
      { action: 'update_user', user_id: otherAdmin, name: 'Renamed' },
      { action: 'update_user', user_id: otherAdmin, role: 'viewer' },
      { action: 'update_user', user_id: otherAdmin, is_active: false },
      { action: 'update_password', user_id: otherAdmin, password: 'takeover-pass-1' },
      { action: 'revoke_session', user_id: otherAdmin },
      { action: 'delete_user', user_id: otherAdmin },
    ];
    for (const body of attempts) {
      const res = await invoke(body);
      assert.equal(res.code, 403, `${body.action} on another admin must be refused`);
      assert.match(res.body.error, /^Only Super Admin can /u);
    }
    assert.deepEqual(mutations, []);
  });
});

test('a settings admin still manages non-admin accounts', async () => {
  await withHarness(false, async (invoke) => {
    assert.equal((await invoke({ action: 'create_user', email: 'b@example.test', password: 'long-password-1', name: 'B', role: 'viewer' })).code, 200);
    assert.equal((await invoke({ action: 'update_user', user_id: operator, role: 'finance' })).code, 200);
    assert.equal((await invoke({ action: 'update_password', user_id: operator, password: 'fresh-password-1' })).code, 200);
    assert.equal((await invoke({ action: 'revoke_session', user_id: operator })).code, 200);
    assert.equal((await invoke({ action: 'delete_user', user_id: operator })).code, 200);
  });
});

test('an admin edits their own account but not their own role or active flag', async () => {
  await withHarness(false, async (invoke, mutations) => {
    // The edit form always re-sends the current role and is_active.
    const same = await invoke({ action: 'update_user', user_id: actor, name: 'Me', email: 'me@example.test', role: 'admin', is_active: true });
    assert.equal(same.code, 200);
    assert.equal((await invoke({ action: 'update_password', user_id: actor, password: 'my-new-password-1' })).code, 200);
    assert.equal((await invoke({ action: 'revoke_session', user_id: actor })).code, 200);

    const before = mutations.length;
    for (const body of [
      { action: 'update_user', user_id: actor, role: 'viewer' },
      { action: 'update_user', user_id: actor, is_active: false },
    ]) {
      const res = await invoke(body);
      assert.equal(res.code, 403);
      assert.match(res.body.error, /^Only Super Admin can /u);
    }
    assert.equal(mutations.length, before, 'refused self changes write nothing');
  });
});

test('Super Admin keeps full control of admin accounts', async () => {
  await withHarness(true, async (invoke) => {
    assert.equal((await invoke({ action: 'create_user', email: 'c@example.test', password: 'long-password-1', name: 'C', role: 'admin' })).code, 200);
    assert.equal((await invoke({ action: 'update_user', user_id: operator, role: 'admin' })).code, 200);
    assert.equal((await invoke({ action: 'update_password', user_id: otherAdmin, password: 'reset-password-1' })).code, 200);
  });
});
