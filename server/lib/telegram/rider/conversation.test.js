import assert from 'node:assert/strict';
import test from 'node:test';
import { handleRiderUpdate } from './conversation.js';
import { isEmployeeExcludedFromImport } from '../../telegramFuelImport.js';

const ARABIC = /[؀-ۿ]/u;
const CHAT_ID = 123456789;
const VIOLATION_ID = '8d3f7444-7e9c-4f11-87aa-d92726b2dede';

const employee = {
  id: '8d3f7444-7e9c-4f11-87aa-d92726b2dede',
  name: 'أحمد علي',
  status: 'active',
  sponsorship_status: 'not_sponsored',
  telegram_notifications_enabled: true,
  preferred_language: 'ar',
};

function createQuery(result) {
  const query = {
    select() { return this; },
    eq() { return this; },
    order() { return this; },
    limit() { return this; },
    maybeSingle() { return Promise.resolve(result); },
    then(resolve, reject) { return Promise.resolve(result).then(resolve, reject); },
  };
  return query;
}

function createAdminClient({ employees = [employee], rateLimitAllowed = true, activityIsNew = true } = {}) {
  const rpcCalls = [];
  return {
    rpcCalls,
    from(table) {
      if (table === 'employees') return createQuery({ data: employees, error: null });
      if (table === 'daily_orders') return createQuery({ data: { date: '2026-07-31' }, error: null });
      throw new Error(`Unexpected table: ${table}`);
    },
    async rpc(name, args) {
      rpcCalls.push([name, args]);
      if (name === 'enforce_rate_limit') return { data: [{ allowed: rateLimitAllowed }], error: null };
      if (name === 'record_telegram_bot_activity') return { data: activityIsNew, error: null };
      if (name === 'rider_daily_notification_rows') {
        return {
          data: [{
            employee_id: employee.id, employee_name: employee.name, daily_orders: 24, month_total: 480, target_orders: 500,
          }],
          error: null,
        };
      }
      throw new Error(`Unexpected RPC: ${name}`);
    },
  };
}

function createTransport() {
  const sent = [];
  const botCalls = [];
  return {
    sent,
    botCalls,
    sendMessage: async (chatId, text, options = {}) => { sent.push({ chatId, text, options }); return { ok: true }; },
    callBot: async (method, payload) => { botCalls.push({ method, payload }); return { ok: true }; },
  };
}

const settings = { enabled: true };

const privateUpdate = (text, languageCode) => ({
  update_id: 100,
  message: {
    message_id: 10,
    chat: { id: CHAT_ID, type: 'private' },
    from: { id: CHAT_ID, username: 'ahmed_rider', ...(languageCode ? { language_code: languageCode } : {}) },
    text,
  },
});

const ackUpdate = (languageCode) => ({
  update_id: 101,
  callback_query: {
    id: 'cbq-1',
    data: `violation_ack:${VIOLATION_ID}`,
    from: { id: CHAT_ID, username: 'ahmed_rider', ...(languageCode ? { language_code: languageCode } : {}) },
    message: { message_id: 11, chat: { id: CHAT_ID, type: 'private' } },
  },
});

async function run(update, clientOptions) {
  const adminClient = createAdminClient(clientOptions);
  const transport = createTransport();
  const result = await handleRiderUpdate({ adminClient, settings, update, transport });
  return { adminClient, transport, result };
}

const ORDER_RPC = 'rider_daily_notification_rows';
const calledOrders = (adminClient) => adminClient.rpcCalls.some(([name]) => name === ORDER_RPC);

// ── Eligibility: one rule, the rider's language ─────────────────────────────

test("a terminated rider is refused in the rider's language", async () => {
  const english = await run(
    privateUpdate('/orders'),
    { employees: [{ ...employee, sponsorship_status: 'terminated', preferred_language: 'en' }] },
  );
  assert.equal(english.result.handled, true);
  assert.equal(english.transport.sent.length, 1);
  assert.match(english.transport.sent[0].text, /not active/u);
  assert.doesNotMatch(english.transport.sent[0].text, ARABIC);
  assert.equal(calledOrders(english.adminClient), false);

  const arabic = await run(
    privateUpdate('/orders'),
    { employees: [{ ...employee, sponsorship_status: 'terminated', preferred_language: 'ar' }] },
  );
  assert.match(arabic.transport.sent[0].text, /غير نشط/u);
  assert.equal(calledOrders(arabic.adminClient), false);
});

test('a terminated rider is refused on the violation acknowledgement, in English with no Arabic', async () => {
  const { transport, result } = await run(
    ackUpdate('en-US'),
    { employees: [{ ...employee, sponsorship_status: 'terminated', preferred_language: 'en' }] },
  );
  assert.equal(result.handled, true);
  assert.equal(transport.botCalls.length, 1);
  assert.equal(transport.botCalls[0].method, 'answerCallbackQuery');
  assert.equal(transport.botCalls[0].payload.show_alert, true);
  assert.doesNotMatch(transport.botCalls[0].payload.text, ARABIC);
  assert.match(transport.botCalls[0].payload.text, /not active/u);
});

const INELIGIBLE = [
  ['inactive status', { status: 'inactive' }],
  ['ended status', { status: 'ended' }],
  ['absconded sponsorship', { sponsorship_status: 'absconded' }],
  ['terminated sponsorship', { sponsorship_status: 'terminated' }],
];

for (const [name, patch] of INELIGIBLE) {
  test(`${name} is refused on both the message and the callback path, in English`, async () => {
    const row = { ...employee, ...patch, preferred_language: 'en' };
    const message = await run(privateUpdate('/orders'), { employees: [row] });
    assert.match(message.transport.sent[0].text, /not active/u);
    assert.doesNotMatch(message.transport.sent[0].text, ARABIC);
    assert.equal(calledOrders(message.adminClient), false);

    const callback = await run(ackUpdate(), { employees: [row] });
    assert.doesNotMatch(callback.transport.botCalls[0].payload.text, ARABIC);
    assert.match(callback.transport.botCalls[0].payload.text, /not active/u);
  });

  test(`the fuel import excludes ${name} too (one rule)`, () => {
    assert.equal(isEmployeeExcludedFromImport({ ...employee, ...patch }), true);
  });
}

test('an active rider is eligible on the message path and for the fuel import', async () => {
  const { transport, adminClient } = await run(privateUpdate('/orders'));
  assert.equal(calledOrders(adminClient), true);
  assert.match(transport.sent[0].text, /24 طلب/u);
  assert.equal(isEmployeeExcludedFromImport(employee), false);
});

test('Telegram switched off for the rider is refused in their language and does not touch the fuel import rule', async () => {
  const row = { ...employee, telegram_notifications_enabled: false, preferred_language: 'en' };
  const { transport, adminClient } = await run(privateUpdate('/orders'), { employees: [row] });
  assert.match(transport.sent[0].text, /not enabled for your account/u);
  assert.doesNotMatch(transport.sent[0].text, ARABIC);
  assert.equal(calledOrders(adminClient), false);
  // The fuel list is an office-side roster: Telegram opt-out does not remove a rider from it.
  assert.equal(isEmployeeExcludedFromImport(row), false);
});

test('the fuel import still drops inventory job titles', () => {
  assert.equal(isEmployeeExcludedFromImport({ ...employee, job_title: 'Warehouse clerk' }), true);
});

// ── Linking ──────────────────────────────────────────────────────────────────

test('an unlinked chat gets the link prompt', async () => {
  const { transport, adminClient, result } = await run(privateUpdate('/orders'), { employees: [] });
  assert.equal(result.handled, true);
  assert.match(transport.sent[0].text, new RegExp(String(CHAT_ID), 'u'));
  assert.equal(transport.sent[0].options.replyMarkup.is_persistent, true);
  assert.equal(calledOrders(adminClient), false);
  assert.equal(adminClient.rpcCalls.some(([name]) => name === 'record_telegram_bot_activity'), false);
});

test('the link prompt is English for an English handset', async () => {
  const { transport } = await run(privateUpdate('/start', 'en-US'), { employees: [] });
  assert.match(transport.sent[0].text, /Welcome to the Wasla bot/u);
});

test('a chat linked to two employees is refused without naming either of them', async () => {
  const { transport } = await run(
    privateUpdate('/start', 'en-US'),
    { employees: [employee, { ...employee, id: '00000000-0000-4000-8000-000000000001', name: 'محمد حسن' }] },
  );
  assert.match(transport.sent[0].text, /could not be identified/u);
  assert.doesNotMatch(transport.sent[0].text, /أحمد علي|محمد حسن/u);
});

test('a violation acknowledgement from an unlinked chat is refused in the handset language', async () => {
  const { transport, result } = await run(ackUpdate('en-US'), { employees: [] });
  assert.equal(result.handled, true);
  assert.doesNotMatch(transport.botCalls[0].payload.text, ARABIC);
  assert.match(transport.botCalls[0].payload.text, /could not be identified/u);
});

// ── Pass-through behaviour ───────────────────────────────────────────────────

test('rider orders reply records activity and shows the latest recorded day', async () => {
  const { adminClient, transport, result } = await run(privateUpdate('/orders'));
  assert.deepEqual(result, { handled: true });
  const activity = adminClient.rpcCalls.find(([name]) => name === 'record_telegram_bot_activity');
  assert.deepEqual(activity[1], {
    p_employee_id: employee.id,
    p_update_id: 100,
    p_telegram_chat_id: CHAT_ID,
    p_action: 'orders',
    p_telegram_username: 'ahmed_rider',
  });
  assert.equal(adminClient.rpcCalls.find(([name]) => name === ORDER_RPC)[1].p_date, '2026-07-31');
  assert.match(transport.sent[0].text, /31-07-2026/u);
  assert.equal(transport.sent[0].options.keyboard, true);
});

test('an explicit real date is queried as given', async () => {
  const { adminClient } = await run(privateUpdate('/orders 2026-07-15'));
  assert.equal(adminClient.rpcCalls.find(([name]) => name === ORDER_RPC)[1].p_date, '2026-07-15');
});

test('a throttled rider is told so in their own language', async () => {
  const { transport, adminClient } = await run(privateUpdate('/orders', 'en-GB'), { rateLimitAllowed: false });
  assert.match(transport.sent[0].text, /Too many requests/u);
  assert.equal(calledOrders(adminClient), false);
});

test('a throttled callback is answered with an alert', async () => {
  const { transport } = await run(ackUpdate('en-GB'), { rateLimitAllowed: false });
  assert.equal(transport.botCalls[0].method, 'answerCallbackQuery');
  assert.match(transport.botCalls[0].payload.text, /Too many requests/u);
});

test('a failing reply is reported in the rider recorded language', async () => {
  const adminClient = createAdminClient({ employees: [{ ...employee, preferred_language: 'en' }] });
  const baseRpc = adminClient.rpc.bind(adminClient);
  adminClient.rpc = async (name, args) => {
    if (name === ORDER_RPC) throw new Error('order figures unavailable');
    return baseRpc(name, args);
  };
  const transport = createTransport();
  const result = await handleRiderUpdate({ adminClient, settings, update: privateUpdate('/orders'), transport });
  assert.deepEqual(result, { handled: true });
  assert.match(transport.sent.at(-1).text, /could not be completed/u);
});

test('the handset language outranks the recorded language', async () => {
  const { transport } = await run(
    privateUpdate('/menu', 'en-US'),
    { employees: [{ ...employee, preferred_language: 'ar' }] },
  );
  assert.equal(transport.sent[0].options.locale, 'en');
});

// ── Successful violation acknowledgement ─────────────────────────────────────

async function acknowledge(preferredLanguage) {
  const inserts = [];
  const row = { ...employee, preferred_language: preferredLanguage };
  const adminClient = createAdminClient({ employees: [row] });
  const baseFrom = adminClient.from.bind(adminClient);
  adminClient.from = (table) => {
    if (table === 'external_deductions') return createQuery({ data: { id: VIOLATION_ID }, error: null });
    if (table === 'telegram_violation_acknowledgements') {
      return { insert: async (payload) => { inserts.push(payload); return { error: null }; } };
    }
    return baseFrom(table);
  };
  const transport = createTransport();
  const result = await handleRiderUpdate({ adminClient, settings, update: ackUpdate(), transport });
  return { inserts, transport, result };
}

test('an eligible English rider acknowledging their violation gets the English confirmation', async () => {
  const { inserts, transport, result } = await acknowledge('en');
  assert.deepEqual(result, { handled: true });
  assert.equal(inserts.length, 1);
  assert.equal(inserts[0].violation_id, VIOLATION_ID);
  assert.equal(inserts[0].employee_id, employee.id);
  assert.equal(transport.botCalls.length, 1);
  assert.equal(transport.botCalls[0].method, 'answerCallbackQuery');
  assert.equal(transport.botCalls[0].payload.text, 'Your acknowledgement has been recorded.');
  assert.doesNotMatch(transport.botCalls[0].payload.text, ARABIC);
});

test('an eligible Arabic rider gets the unchanged Arabic confirmation', async () => {
  const { inserts, transport } = await acknowledge('ar');
  assert.equal(inserts.length, 1);
  assert.equal(transport.botCalls[0].payload.text, 'تم تسجيل اطلاعك على المخالفة.');
});

test('a redelivered update (already recorded) has no side effects', async () => {
  const { adminClient, transport, result } = await run(privateUpdate('/orders'), { activityIsNew: false });
  assert.deepEqual(result, { handled: true });
  assert.equal(calledOrders(adminClient), false);
  assert.deepEqual(transport.sent, []);
});

test('a redelivered violation acknowledgement is not applied twice', async () => {
  const { transport } = await run(ackUpdate('ar'), { activityIsNew: false });
  assert.deepEqual(transport.botCalls.filter((call) => call.method !== 'answerCallbackQuery'), []);
});
