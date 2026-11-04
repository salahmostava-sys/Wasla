import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const api = require('../../../api/_lib.js');
const actor = '85000000-0000-4000-8000-000000000001';

// The finance role alone no longer runs the salary engine: an explicit denial of
// the salaries permission has to hold here too, as it does in the database.
async function run(permissions, body, tag) {
  const originalAuth = api.requireAuth;
  const originalAdmin = api.getAdminClient;
  const asked = [];
  const engineCalls = [];
  api.requireAuth = async () => ({
    user: { id: actor },
    callerClient: {
      from: () => ({ select() { return this; }, eq: async () => ({ data: [{ role: 'finance' }], error: null }) }),
      rpc: async (name, args) => {
        assert.equal(name, 'has_permission');
        asked.push(`${args.p_resource}.${args.p_action}`);
        return { data: permissions.includes(`${args.p_resource}.${args.p_action}`), error: null };
      },
    },
  });
  api.getAdminClient = () => ({
    rpc: async (name) => {
      if (name === 'enforce_rate_limit') return { data: [{ allowed: true }], error: null };
      engineCalls.push(name);
      return { data: [{ ok: true }], error: null };
    },
  });
  try {
    const { salaryEngineHandler } = await import(`../domains/salary.js?salary-permission-${tag}`);
    const res = { code: 200, setHeader() {}, status(code) { this.code = code; return this; }, json(payload) { this.body = payload; return this; } };
    await salaryEngineHandler({ body }, res);
    return { res, asked, engineCalls };
  } finally {
    api.requireAuth = originalAuth;
    api.getAdminClient = originalAdmin;
  }
}

test('a finance user whose salaries permission is denied cannot run the engine', async () => {
  const { res, engineCalls } = await run([], { mode: 'month_preview', month_year: '2026-05' }, 'denied');
  assert.equal(res.code, 403);
  assert.deepEqual(engineCalls, []);
});

test('preview needs salaries.view, calculation needs salaries.edit', async () => {
  const view = await run(['salaries.view'], { mode: 'month_preview', month_year: '2026-05' }, 'view-ok');
  assert.equal(view.res.code, 200);
  assert.deepEqual(view.asked, ['salaries.view']);

  const calcDenied = await run(['salaries.view'], { mode: 'month', month_year: '2026-05' }, 'calc-denied');
  assert.equal(calcDenied.res.code, 403);
  assert.deepEqual(calcDenied.engineCalls, []);

  const calc = await run(['salaries.edit'], { mode: 'month', month_year: '2026-05' }, 'calc-ok');
  assert.equal(calc.res.code, 200);
  assert.deepEqual(calc.engineCalls, ['calculate_salary_for_month']);
});
