/**
 * Cross-role isolation and per-role scope (§8, §21, §25, §26, §31).
 *
 * The registry tests prove a caller cannot pick their role. These prove that having
 * a role gets them nothing outside it — that the three bots are three boundaries and
 * not three front doors to one system.
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TelegramAuthorizationError,
  OPERATIONS_IBAN_REVIEW_CAPABILITY,
  assertExecutiveDomain,
  assertRiderOwnsEmployee,
  assertRoleCapability,
  authorizeExecutiveAction,
  authorizeOperationsAction,
  authorizeOperationsIbanReview,
  authorizeRiderScope,
  roleMayReachCapability,
} from './authorization.js';
import { TelegramDeniedError } from './denyPolicy.js';

const riderBot = { role: 'rider', token: 't', webhookSecret: 's' };
const operationsBot = { role: 'operations', token: 't', webhookSecret: 's' };
const executiveBot = { role: 'executive', token: 't', webhookSecret: 's' };

const OWN_ID = '8d3f7444-7e9c-4f11-87aa-d92726b2dede';
const OTHER_ID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

const activeEmployee = {
  id: OWN_ID,
  name: 'أحمد علي',
  status: 'active',
  sponsorship_status: 'not_sponsored',
  telegram_notifications_enabled: true,
};

const reasonOf = (fn) => {
  try {
    const result = fn();
    if (result && typeof result.then === 'function') return result.then(() => null, (error) => error.reason);
    return null;
  } catch (error) {
    return error.reason;
  }
};

// ── Rider: self scope only ───────────────────────────────────────────────────

test('a linked rider gets a scope for their own employee', () => {
  const scope = authorizeRiderScope(riderBot, { employee: activeEmployee });
  assert.equal(scope.employeeId, OWN_ID);
  assert.equal(scope.role, 'rider');
});

test('the rider may act on their own employee id', () => {
  const scope = authorizeRiderScope(riderBot, { employee: activeEmployee });
  assert.equal(assertRiderOwnsEmployee(scope, OWN_ID), OWN_ID);
});

test('an arbitrary employee id is denied to the rider', () => {
  const scope = authorizeRiderScope(riderBot, { employee: activeEmployee });
  // Every shape a smuggled id could take: another rider, blank, absent, a
  // wildcard, and a prefix of the real id.
  for (const smuggled of [OTHER_ID, '', null, undefined, '*', OWN_ID.slice(0, 8)]) {
    assert.throws(
      () => assertRiderOwnsEmployee(scope, smuggled),
      (error) => error instanceof TelegramAuthorizationError && error.reason === 'rider_scope_violation',
      `employee id ${JSON.stringify(smuggled)} must be refused`,
    );
  }
});

test('an unlinked chat gets no rider scope', () => {
  assert.equal(reasonOf(() => authorizeRiderScope(riderBot, { employee: null })), 'rider_not_linked');
});

test('an inactive, ended or absconded employee gets no rider scope', () => {
  assert.equal(
    reasonOf(() => authorizeRiderScope(riderBot, { employee: { ...activeEmployee, status: 'inactive' } })),
    'employee_not_active',
  );
  assert.equal(
    reasonOf(() => authorizeRiderScope(riderBot, { employee: { ...activeEmployee, status: 'ended' } })),
    'employee_not_active',
  );
  assert.equal(
    reasonOf(() => authorizeRiderScope(riderBot, { employee: { ...activeEmployee, sponsorship_status: 'absconded' } })),
    'employee_absconded',
  );
  assert.equal(
    reasonOf(() => authorizeRiderScope(riderBot, { employee: { ...activeEmployee, telegram_notifications_enabled: false } })),
    'telegram_disabled_for_employee',
  );
});

test('a terminated rider gets no rider scope', () => {
  assert.equal(
    reasonOf(() => authorizeRiderScope(riderBot, { employee: { ...activeEmployee, sponsorship_status: 'terminated' } })),
    'employee_terminated',
  );
});

test('the Telegram opt-out can be left out of the check for office-side rosters', () => {
  const optedOut = { ...activeEmployee, telegram_notifications_enabled: false };
  assert.equal(reasonOf(() => authorizeRiderScope(riderBot, { employee: optedOut })), 'telegram_disabled_for_employee');
  assert.equal(
    authorizeRiderScope(riderBot, { employee: optedOut }, { requireTelegramEnabled: false }).employeeId,
    OWN_ID,
  );
  // The account-state rules still apply when the opt-out is ignored.
  assert.equal(
    reasonOf(() => authorizeRiderScope(
      riderBot, { employee: { ...optedOut, status: 'ended' } }, { requireTelegramEnabled: false },
    )),
    'employee_not_active',
  );
});

test('a non-rider bot cannot obtain a rider scope', () => {
  assert.equal(reasonOf(() => authorizeRiderScope(operationsBot, { employee: activeEmployee })), 'wrong_bot_role');
  assert.equal(reasonOf(() => authorizeRiderScope(executiveBot, { employee: activeEmployee })), 'wrong_bot_role');
});

// ── Cross-role capability isolation ──────────────────────────────────────────

test('the rider bot cannot invoke an operations action', () => {
  for (const capability of [
    'operations.riders.search', 'operations.summary.daily', 'operations.requests.pending',
  ]) {
    assert.equal(roleMayReachCapability('rider', capability), false, capability);
  }
});

test('the rider bot cannot invoke an executive action', () => {
  for (const capability of ['executive.workforce', 'executive.fleet', 'executive.finance']) {
    assert.equal(roleMayReachCapability('rider', capability), false, capability);
  }
});

test('the operations bot cannot invoke a rider-private action', () => {
  assert.equal(roleMayReachCapability('operations', 'rider.self.documents'), false);
  assert.equal(roleMayReachCapability('operations', 'rider.self'), false);
});

test('the operations bot cannot invoke an executive-only action', () => {
  assert.equal(roleMayReachCapability('operations', 'executive.summary'), false);
  assert.equal(roleMayReachCapability('operations', 'executive.finance'), false);
});

test('the executive bot cannot invoke a rider-private or operations action', () => {
  assert.equal(roleMayReachCapability('executive', 'rider.self'), false);
  assert.equal(roleMayReachCapability('executive', 'operations.riders'), false);
});

test('an unknown capability is refused for every role', () => {
  for (const role of ['rider', 'operations', 'executive']) {
    assert.equal(roleMayReachCapability(role, 'something.invented'), false);
    assert.equal(roleMayReachCapability(role, ''), false);
    assert.equal(roleMayReachCapability(role, null), false);
  }
});

test('prefix matching respects capability boundaries', () => {
  assert.equal(roleMayReachCapability('operations', 'operations.riders'), true);
  assert.equal(roleMayReachCapability('operations', 'operations.riders.search'), true);
  // Must not match by shared spelling alone.
  assert.equal(roleMayReachCapability('operations', 'operations.ridersalary'), false);
});

test('an unknown role throws rather than silently matching nothing', () => {
  assert.throws(() => assertRoleCapability('superuser', 'operations.riders'), TypeError);
  assert.throws(() => assertRoleCapability(undefined, 'operations.riders'), TypeError);
});

// ── Operations: group AND member, never group alone ──────────────────────────

const operationsActor = (overrides = {}) => async () => ({
  userId: 'user-1',
  isActive: true,
  capabilities: ['operations.riders.search'],
  ...overrides,
});

const operationsCall = (overrides = {}) => authorizeOperationsAction(operationsBot, {
  chatId: -100123,
  senderTelegramUserId: 555,
  settings: { operations_group_id: -100123 },
  capability: 'operations.riders.search',
  resolveOperationsActor: operationsActor(),
  ...overrides,
});

test('an authorized operations member in the configured group succeeds', async () => {
  const scope = await operationsCall();
  assert.equal(scope.role, 'operations');
  assert.equal(scope.userId, 'user-1');
});

test('the wrong group is denied even for an authorized member', async () => {
  assert.equal(await reasonOf(() => operationsCall({ chatId: -100999 })), 'chat_not_operations_group');
});

test('an unconfigured operations group denies everything', async () => {
  assert.equal(await reasonOf(() => operationsCall({ settings: {} })), 'chat_not_operations_group');
  assert.equal(await reasonOf(() => operationsCall({ settings: null })), 'chat_not_operations_group');
});

test('the legacy admin_group_id is accepted as the operations group during migration', async () => {
  const scope = await authorizeOperationsAction(operationsBot, {
    chatId: -100777,
    senderTelegramUserId: 555,
    settings: { admin_group_id: -100777 },
    capability: 'operations.riders.search',
    resolveOperationsActor: operationsActor(),
  });
  assert.equal(scope.role, 'operations');
});

test('group membership alone is not authorization', async () => {
  // Right bot, right group, but the sender maps to no Wasla user. This is the §21
  // property: being in the chat must not be sufficient.
  assert.equal(
    await reasonOf(() => operationsCall({ resolveOperationsActor: async () => null })),
    'sender_not_wasla_user',
  );
});

test('an inactive Wasla account is denied in the operations group', async () => {
  assert.equal(
    await reasonOf(() => operationsCall({ resolveOperationsActor: operationsActor({ isActive: false }) })),
    'wasla_user_inactive',
  );
});

test('a Wasla user without the operations permission is denied', async () => {
  assert.equal(
    await reasonOf(() => operationsCall({ resolveOperationsActor: operationsActor({ capabilities: [] }) })),
    'missing_operations_permission',
  );
  assert.equal(
    await reasonOf(() => operationsCall({
      resolveOperationsActor: operationsActor({ capabilities: ['operations.orders'] }),
    })),
    'missing_operations_permission',
  );
});

test('IBAN review requires the exact Wasla capability, not group membership', async () => {
  const options = {
    chatId: -100123,
    senderTelegramUserId: 555,
    settings: { operations_group_id: -100123 },
  };

  const scope = await authorizeOperationsIbanReview(operationsBot, {
    ...options,
    resolveOperationsActor: operationsActor({
      capabilities: [OPERATIONS_IBAN_REVIEW_CAPABILITY],
    }),
  });
  assert.equal(scope.capability, OPERATIONS_IBAN_REVIEW_CAPABILITY);

  assert.equal(
    await reasonOf(() => authorizeOperationsIbanReview(operationsBot, {
      ...options,
      resolveOperationsActor: async () => null,
    })),
    'sender_not_wasla_user',
  );
  assert.equal(
    await reasonOf(() => authorizeOperationsIbanReview(operationsBot, {
      ...options,
      resolveOperationsActor: operationsActor({ capabilities: ['operations.requests'] }),
    })),
    'missing_operations_permission',
  );
});

test('IBAN review rejects the wrong bot and wrong operations group', async () => {
  const options = {
    chatId: -100123,
    senderTelegramUserId: 555,
    settings: { operations_group_id: -100123 },
    resolveOperationsActor: operationsActor({
      capabilities: [OPERATIONS_IBAN_REVIEW_CAPABILITY],
    }),
  };
  assert.equal(
    await reasonOf(() => authorizeOperationsIbanReview(riderBot, options)),
    'wrong_bot_role',
  );
  assert.equal(
    await reasonOf(() => authorizeOperationsIbanReview(operationsBot, {
      ...options,
      chatId: -100999,
    })),
    'chat_not_operations_group',
  );
});

test('an anonymous sender is denied in the operations group', async () => {
  assert.equal(await reasonOf(() => operationsCall({ senderTelegramUserId: null })), 'sender_unknown');
  assert.equal(await reasonOf(() => operationsCall({ senderTelegramUserId: undefined })), 'sender_unknown');
});

test('the rider bot cannot drive an operations action', async () => {
  assert.equal(
    await reasonOf(() => authorizeOperationsAction(riderBot, {
      chatId: -100123,
      senderTelegramUserId: 555,
      settings: { operations_group_id: -100123 },
      capability: 'operations.riders.search',
      resolveOperationsActor: operationsActor(),
    })),
    'wrong_bot_role',
  );
});

test('a payroll capability is denied before the actor is even looked up', async () => {
  let lookedUp = false;
  await assert.rejects(
    () => operationsCall({
      capability: 'finance.salary.view',
      resolveOperationsActor: async () => { lookedUp = true; return { userId: 'u', isActive: true, capabilities: ['finance.salary.view'] }; },
    }),
    // Refused as not-in-role: payroll is on no role's allow list, so it never gets
    // as far as the deny list. Both refuse; the allow list refuses first.
    (error) => error instanceof TelegramAuthorizationError,
  );
  assert.equal(lookedUp, false, 'a denied capability must not trigger a database lookup');
});

// ── Executive: the full chain, no shortcuts ──────────────────────────────────

const executiveActor = (overrides = {}) => async () => ({
  userId: 'exec-1',
  isActive: true,
  executiveAccessEnabled: true,
  allowedDomains: ['executive.workforce', 'executive.fleet'],
  ...overrides,
});

const executiveCall = (overrides = {}) => authorizeExecutiveAction(executiveBot, {
  senderTelegramUserId: 777,
  capability: 'executive.workforce',
  resolveExecutiveActor: executiveActor(),
  ...overrides,
});

test('an authorized executive with the domain configured succeeds', async () => {
  const scope = await executiveCall();
  assert.equal(scope.role, 'executive');
  assert.equal(scope.userId, 'exec-1');
});

test('an unknown Telegram user is denied by the executive bot', async () => {
  assert.equal(
    await reasonOf(() => executiveCall({ resolveExecutiveActor: async () => null })),
    'sender_not_wasla_user',
  );
});

test('knowing the bot and pressing start is not authorization', async () => {
  // A real Wasla user, active, who simply has not been granted Telegram executive
  // access. Starting the bot must get them nothing.
  assert.equal(
    await reasonOf(() => executiveCall({
      resolveExecutiveActor: executiveActor({ executiveAccessEnabled: false }),
    })),
    'executive_access_not_granted',
  );
  assert.equal(
    await reasonOf(() => executiveCall({
      resolveExecutiveActor: executiveActor({ executiveAccessEnabled: undefined }),
    })),
    'executive_access_not_granted',
  );
});

test('an inactive executive account is denied', async () => {
  assert.equal(
    await reasonOf(() => executiveCall({ resolveExecutiveActor: executiveActor({ isActive: false }) })),
    'wasla_user_inactive',
  );
});

test('an unconfigured executive domain is denied', async () => {
  assert.equal(
    await reasonOf(() => executiveCall({ capability: 'executive.compliance' })),
    'executive_domain_not_configured',
  );
});

test('executive finance requires the finance domain to be configured explicitly', async () => {
  assert.equal(
    await reasonOf(() => executiveCall({ capability: 'executive.finance.payroll' })),
    'executive_domain_not_configured',
  );
  assert.equal(
    await reasonOf(() => executiveCall({
      capability: 'executive.finance.payroll',
      resolveExecutiveActor: executiveActor({ allowedDomains: ['executive.finance'] }),
    })),
    'executive_domain_not_configured',
  );
  const scope = await executiveCall({
    capability: 'executive.finance.payroll',
    resolveExecutiveActor: executiveActor({ allowedDomains: ['executive.finance.payroll'] }),
  });
  assert.equal(scope.capability, 'executive.finance.payroll');
});

test('there is no wildcard or full-access executive mode', () => {
  // An empty, absent or wildcard domain list authorizes nothing. §26 requires that
  // a half-configured executive is locked out rather than unrestricted.
  for (const allowedDomains of [[], undefined, null, ['*'], [''], ['   ']]) {
    assert.throws(
      () => assertExecutiveDomain({ allowedDomains }, 'executive.workforce'),
      (error) => error instanceof TelegramAuthorizationError
        && error.reason === 'executive_domain_not_configured',
      `allowedDomains ${JSON.stringify(allowedDomains)} must authorize nothing`,
    );
  }
});

test('the operations bot cannot drive an executive action', async () => {
  assert.equal(
    await reasonOf(() => authorizeExecutiveAction(operationsBot, {
      senderTelegramUserId: 777,
      capability: 'executive.workforce',
      resolveExecutiveActor: executiveActor(),
    })),
    'wrong_bot_role',
  );
});

// ── Refusals leak nothing ────────────────────────────────────────────────────

test('refusal messages describe nothing about what was refused', () => {
  const scope = authorizeRiderScope(riderBot, { employee: activeEmployee });
  const errors = [];
  try { assertRiderOwnsEmployee(scope, OTHER_ID); } catch (error) { errors.push(error); }
  try { assertRoleCapability('rider', 'operations.riders'); } catch (error) { errors.push(error); }
  for (const error of errors) {
    assert.ok(!error.message.includes(OTHER_ID), 'no employee id in the message');
    assert.ok(!error.message.includes('operations'), 'no capability name in the message');
    assert.ok(error instanceof TelegramAuthorizationError || error instanceof TelegramDeniedError);
  }
});
