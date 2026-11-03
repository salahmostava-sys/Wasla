import test from 'node:test';
import assert from 'node:assert/strict';

import { handleExecutiveUpdate, parseExecutiveIntent } from './executive.js';

const bot = { role: 'executive', token: 'server-only' };
const update = {
  update_id: 21,
  message: {
    message_id: 9,
    chat: { id: 7001, type: 'private' },
    from: { id: 7001, language_code: 'en' },
    text: '/summary',
  },
};

const actor = (overrides = {}) => ({
  userId: '11111111-1111-4111-8111-111111111111',
  isActive: true,
  executiveAccessEnabled: true,
  allowedDomains: ['executive.summary'],
  capabilities: ['executive.summary'],
  ...overrides,
});

test('executive commands map to explicit domains and payroll stays distinct', () => {
  assert.equal(parseExecutiveIntent('/summary').capability, 'executive.summary');
  assert.equal(parseExecutiveIntent('/finance').capability, 'executive.finance');
  assert.equal(parseExecutiveIntent('/payroll').capability, 'executive.finance.payroll');
  assert.equal(parseExecutiveIntent('select * from salary_records'), null);
});

test('executive runtime is private-chat only', async () => {
  const groupUpdate = { ...update, message: { ...update.message, chat: { id: -1001, type: 'group' } } };
  const result = await handleExecutiveUpdate({ bot, update: groupUpdate, resolveActor: async () => actor() });
  assert.equal(result.denied, true);
  assert.equal(result.reason, 'private_chat_required');
});

for (const scenario of [
  { name: 'unmapped actor', resolve: async () => null, reason: 'sender_not_wasla_user' },
  { name: 'disabled access', resolve: async () => actor({ executiveAccessEnabled: false }), reason: 'executive_access_not_granted' },
  { name: 'unlisted domain', resolve: async () => actor({ allowedDomains: ['executive.fleet'] }), reason: 'executive_domain_not_configured' },
  { name: 'missing Wasla capability', resolve: async () => actor({ capabilities: [] }), reason: 'missing_executive_permission' },
]) {
  test(`executive runtime rejects ${scenario.name}`, async () => {
    const result = await handleExecutiveUpdate({ bot, update, resolveActor: scenario.resolve });
    assert.equal(result.denied, true);
    assert.equal(result.reason, scenario.reason);
  });
}

test('payroll is denied by default and works only when domain and Wasla permission are explicit', async () => {
  const payrollUpdate = { ...update, message: { ...update.message, text: '/payroll' } };
  const denied = await handleExecutiveUpdate({
    bot, update: payrollUpdate,
    resolveActor: async () => actor({ allowedDomains: ['executive.finance'], capabilities: ['executive.finance.payroll'] }),
  });
  assert.equal(denied.reason, 'executive_domain_not_configured');

  const deliveries = [];
  const allowed = await handleExecutiveUpdate({
    bot, update: payrollUpdate,
    resolveActor: async () => actor({
      allowedDomains: ['executive.finance.payroll'], capabilities: ['executive.finance.payroll'],
    }),
    readData: async () => ({ text: 'Approved payroll total: 100' }),
    deliver: async (delivery) => deliveries.push(delivery),
  });
  assert.equal(allowed.handled, true);
  assert.equal(deliveries.length, 1);
});

test('the executive reply language follows the handset language through the shared resolver', async () => {
  const seen = [];
  for (const languageCode of ['en', 'en-US', 'ar-SA', 'fr', undefined]) {
    await handleExecutiveUpdate({
      bot,
      update: { ...update, message: { ...update.message, from: { id: 7001, language_code: languageCode } } },
      resolveActor: async () => actor(),
      readData: async (_intent, { locale }) => { seen.push(locale); return { text: 'ok' }; },
      deliver: async () => {},
    });
  }
  assert.deepEqual(seen, ['en', 'en', 'ar', 'ar', 'ar']);
});
