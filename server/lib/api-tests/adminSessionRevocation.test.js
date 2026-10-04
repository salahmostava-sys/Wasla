import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const api = require('../../../api/_lib.js');
const originalAuth = api.requireAuth;
const originalAdmin = api.getAdminClient;
const actor = '82000000-0000-0000-0000-000000000005';
const target = '82000000-0000-0000-0000-000000000004';

test('admin revokes the target user through the service RPC, and reports RPC failure', async () => {
  const calls = [];
  let revokeError = null;
  const caller = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { is_super_admin: true }, error: null }) }) }) }) };
  api.requireAuth = async () => ({ user: { id: actor }, callerClient: caller });
  api.getAdminClient = () => ({ rpc: async (name, args) => {
    if (name === 'enforce_rate_limit') return { data: [{ allowed: true }], error: null };
    calls.push({ name, args });
    return { data: 2, error: revokeError };
  }, auth: { admin: { signOut: () => { throw new Error('UUID must not be sent to JWT signOut'); } } } });
  try {
    const { adminUpdateUserHandler } = await import('../domains/admin.js?session-revocation-test');
    const invoke = async () => {
      const res = { code: 200, body: null, setHeader() {}, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
      await adminUpdateUserHandler({ body: { action: 'revoke_session', user_id: target } }, res);
      return res;
    };
    const success = await invoke();
    assert.equal(success.code, 200);
    assert.deepEqual(success.body, { success: true });
    assert.deepEqual(calls, [{ name: 'admin_revoke_user_sessions', args: { p_user_id: target } }]);
    revokeError = { message: 'RPC unavailable' };
    const failed = await invoke();
    assert.equal(failed.code, 500);
    assert.deepEqual(failed.body, { error: 'Internal server error' });
  } finally {
    api.requireAuth = originalAuth;
    api.getAdminClient = originalAdmin;
  }
});
