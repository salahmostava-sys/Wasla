import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const api = require('../../../api/_lib.js');

const ACTOR_ID = '86000000-0000-4000-8000-000000000001';
const EMPLOYEE_ID = '86000000-0000-4000-8000-000000000099';

async function invokeSalary({
  role = 'finance',
  hasPermission = true,
  rateAllowed = true,
  rpcResult = { data: [{ net_salary: 3500 }], error: null },
  body,
  tag,
}) {
  const originalAuth = api.requireAuth;
  const originalAdmin = api.getAdminClient;
  const originalLogError = api.logError;
  const originalLogInfo = api.logInfo;
  const rpcCalls = [];

  api.logError = () => null;
  api.logInfo = () => null;
  api.requireAuth = () => Promise.resolve({
    user: { id: ACTOR_ID },
    callerClient: {
      from: () => ({ select() { return this; }, eq: () => Promise.resolve({ data: [{ role }], error: null }) }),
      rpc: () => Promise.resolve({ data: hasPermission, error: null }),
    },
  });
  api.getAdminClient = () => ({
    rpc: (name, args) => {
      if (name === 'enforce_rate_limit') return Promise.resolve({ data: [{ allowed: rateAllowed }], error: null });
      rpcCalls.push({ name, args });
      return Promise.resolve(rpcResult);
    },
  });

  try {
    const { salaryEngineHandler } = await import(`./salary.js?salary-domain-${tag}`);
    const res = {
      code: 200,
      headers: {},
      setHeader(k, v) { this.headers[k] = v; },
      status(code) { this.code = code; return this; },
      json(payload) { this.body = payload; return this; },
    };
    await salaryEngineHandler({ body }, res);
    return { res, rpcCalls };
  } finally {
    api.requireAuth = originalAuth;
    api.getAdminClient = originalAdmin;
    api.logError = originalLogError;
    api.logInfo = originalLogInfo;
  }
}

test('employee mode forwards normalized RPC parameters and returns rows', async () => {
  const { res, rpcCalls } = await invokeSalary({
    body: {
      mode: 'employee',
      month_year: '2026-12',
      employee_id: EMPLOYEE_ID,
      payment_method: 'bank',
      manual_deduction: 150,
      manual_deduction_note: 'خصم مخالفة',
    },
    tag: 'employee-ok',
  });

  assert.equal(res.code, 200);
  assert.deepEqual(res.body, { data: [{ net_salary: 3500 }] });
  assert.deepEqual(rpcCalls, [{
    name: 'calculate_salary_for_employee_month',
    args: {
      p_employee_id: EMPLOYEE_ID,
      p_month_year: '2026-12',
      p_payment_method: 'bank',
      p_manual_deduction: 150,
      p_manual_deduction_note: 'خصم مخالفة',
    },
  }]);
});

test('returns 400 on invalid request payload before invoking RPCs', async () => {
  const { res, rpcCalls } = await invokeSalary({
    body: { mode: 'employee', month_year: 'bad-month', employee_id: EMPLOYEE_ID },
    tag: 'invalid-payload',
  });

  assert.equal(res.code, 400);
  assert.equal(rpcCalls.length, 0);
});

test('returns 429 when rate limit denies the caller', async () => {
  const { res, rpcCalls } = await invokeSalary({
    rateAllowed: false,
    body: { mode: 'month_preview', month_year: '2026-12' },
    tag: 'rate-limited',
  });

  assert.equal(res.code, 429);
  assert.equal(rpcCalls.length, 0);
});

test('redacts unexpected database errors into generic 500 response', async () => {
  const { res } = await invokeSalary({
    rpcResult: { data: null, error: { message: 'relation "private.secret_ledger" violates constraint' } },
    body: { mode: 'month', month_year: '2026-12' },
    tag: 'redact-db-error',
  });

  assert.equal(res.code, 500);
  assert.deepEqual(res.body, { error: 'Internal server error' });
});
