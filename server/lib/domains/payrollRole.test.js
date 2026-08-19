import test from 'node:test';
import assert from 'node:assert/strict';

import { callerHasPayrollRole } from './payrollRole.js';

/**
 * The shared payroll-role gate. This is what T3 section 46 layers on TOP of
 * settings.can_edit before a caller may send a salary slip over Telegram — see
 * the `salary_slip_*` branch in telegramHandler (domains/telegram.js).
 */

function roleClient(roles) {
  return {
    from() {
      return {
        select() { return this; },
        eq: async () => ({ data: roles.map((role) => ({ role })), error: null }),
      };
    },
  };
}

test('an admin has the payroll role', async () => {
  assert.equal(await callerHasPayrollRole(roleClient(['admin']), 'u1'), true);
});

test('a finance user has the payroll role', async () => {
  assert.equal(await callerHasPayrollRole(roleClient(['finance']), 'u1'), true);
});

test('an operations or viewer user does NOT have the payroll role', async () => {
  assert.equal(await callerHasPayrollRole(roleClient(['operations']), 'u1'), false);
  assert.equal(await callerHasPayrollRole(roleClient(['viewer']), 'u1'), false);
  assert.equal(await callerHasPayrollRole(roleClient([]), 'u1'), false);
});

test('a query error is surfaced, not swallowed into a false allow', async () => {
  const client = { from: () => ({ select() { return this; }, eq: async () => ({ data: null, error: { message: 'db down' } }) }) };
  await assert.rejects(() => callerHasPayrollRole(client, 'u1'), /db down/u);
});
