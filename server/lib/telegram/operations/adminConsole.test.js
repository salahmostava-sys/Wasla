import assert from 'node:assert/strict';
import test from 'node:test';

import {
  handleAdminConsole,
  renderDailyStats,
  renderRiderSearch,
} from './adminConsole.js';

const SENDER_ID = 700123;
const SENDER_USER_ID = '77777777-7777-4777-8777-777777777777';
const NATIONAL_ID = '2456789012';
const PHONE = '0501234567';

const EMPLOYEE = {
  id: '33333333-3333-4333-8333-333333333333',
  name: 'سالم أحمد المحمدي',
  name_en: 'Salem Ahmed',
  national_id: NATIONAL_ID,
  phone: PHONE,
  status: 'active',
  city: 'الرياض',
  telegram_chat_id: '6325368626',
  telegram_username: 'salem_rider',
};

const MAPPING = {
  id: 'mapping-1',
  user_id: SENDER_USER_ID,
  telegram_user_id: String(SENDER_ID),
  operations_enabled: true,
  executive_enabled: false,
  executive_domains: [],
  is_active: true,
  verified_at: '2026-08-01T00:00:00.000Z',
};

/**
 * Admin client for one console sender. `permissions` maps a permission key to the
 * explicit user_permissions row ({ can_view, can_edit }); a key that is absent has
 * no row. `employees` is what the rider search finds.
 */
function consoleClient({
  mapping = MAPPING,
  profile = { id: SENDER_USER_ID, name: 'مدير', is_active: true },
  permissions = { employees: { can_view: true, can_edit: true } },
  employees = [EMPLOYEE],
} = {}) {
  const tablesRead = [];
  return {
    tablesRead,
    from(table) {
      tablesRead.push(table);
      const filters = {};
      const query = {
        select() { return query; },
        eq(column, value) { filters[column] = value; return query; },
        or() { return query; },
        is() { return query; },
        order() { return query; },
        limit() {
          if (table === 'employees') return Promise.resolve({ data: employees, error: null });
          return query;
        },
        maybeSingle() {
          if (table === 'telegram_actor_mappings') return Promise.resolve({ data: mapping, error: null });
          if (table === 'profiles') return Promise.resolve({ data: profile, error: null });
          if (table === 'user_permissions') {
            return Promise.resolve({ data: permissions[filters.permission_key] ?? null, error: null });
          }
          if (table === 'daily_orders') return Promise.resolve({ data: { date: '2026-08-15' }, error: null });
          return Promise.resolve({ data: null, error: null });
        },
      };
      if (table === 'user_roles') {
        query.then = (resolve, reject) => Promise.resolve({ data: [], error: null }).then(resolve, reject);
      }
      return query;
    },
    rpc() {
      return Promise.resolve({ data: [], error: null });
    },
  };
}

async function runConsole({ text, client = consoleClient(), personal = true, from = { id: SENDER_ID } }) {
  const calls = [];
  const fetchImpl = async (url, opts) => {
    calls.push({ url, body: JSON.parse(opts.body) });
    return { ok: true, json: async () => ({ ok: true, result: {} }) };
  };
  const outcome = await handleAdminConsole({
    adminClient: client,
    botToken: 'TEST_BOT_TOKEN',
    chatId: personal ? SENDER_ID : -100123456,
    fetchImpl,
    locale: 'ar',
    isAdminGroup: !personal,
    isAdminPersonal: personal,
    message: { message_id: 1, chat: { id: personal ? SENDER_ID : -100123456 }, from, text },
  });
  const sent = calls.filter((call) => call.url.includes('sendMessage')).map((call) => call.body.text);
  return { outcome, sent, calls };
}

test('/find without a linked actor is refused and leaks nothing', async () => {
  const client = consoleClient({ mapping: null });
  const { outcome, sent } = await runConsole({ text: '/find سالم', client });
  assert.equal(outcome.handled, true);
  assert.equal(sent.length, 1);
  assert.ok(!sent[0].includes(NATIONAL_ID));
  assert.ok(!sent[0].includes(PHONE));
  assert.ok(!sent[0].includes('سالم'));
  assert.ok(sent[0].includes('غير مصرّح'));
  assert.ok(!client.tablesRead.includes('employees'), 'the rider table must not be queried');
});

test('/find without a sender id is refused', async () => {
  const { sent } = await runConsole({ text: '/find سالم', from: null });
  assert.equal(sent.length, 1);
  assert.ok(sent[0].includes('غير مصرّح'));
  assert.ok(!sent[0].includes(NATIONAL_ID));
});

test('/find by an actor lacking the riders capability is refused', async () => {
  const client = consoleClient({ permissions: { employees: { can_view: false, can_edit: false } } });
  const { sent } = await runConsole({ text: '/find سالم', client });
  assert.ok(sent[0].includes('غير مصرّح'));
  assert.ok(!sent[0].includes(NATIONAL_ID));
});

test('/find by an inactive Wasla profile is refused', async () => {
  const client = consoleClient({ profile: { id: SENDER_USER_ID, name: 'x', is_active: false } });
  const { sent } = await runConsole({ text: '/find سالم', client });
  assert.ok(sent[0].includes('غير مصرّح'));
});

test('plain-text rider search in the personal chat is gated the same way', async () => {
  const client = consoleClient({ mapping: null });
  const { sent } = await runConsole({ text: 'سالم', client });
  assert.ok(sent[0].includes('غير مصرّح'));
  assert.ok(!sent[0].includes(NATIONAL_ID));
});

test('/find with operations.riders.search returns the card', async () => {
  const { sent } = await runConsole({ text: '/find سالم' });
  assert.equal(sent.length, 1);
  assert.ok(sent[0].includes('بطاقة بيانات المندوب'));
  assert.ok(sent[0].includes(EMPLOYEE.name));
});

test('an active Super Admin with no explicit row passes the effective rule', async () => {
  const client = consoleClient({
    permissions: {},
    profile: { id: SENDER_USER_ID, name: 'مدير', is_active: true, is_super_admin: true },
  });
  const { sent } = await runConsole({ text: '/find سالم', client });
  assert.ok(sent[0].includes('بطاقة بيانات المندوب'));
  assert.ok(sent[0].includes(NATIONAL_ID), 'a Super Admin holds the sensitive-data permission');
});

test('the card hides national id and phone without the sensitive-data permission', async () => {
  const client = consoleClient({ permissions: { employees: { can_view: true, can_edit: false } } });
  const { sent } = await runConsole({ text: '/find سالم', client });
  assert.ok(sent[0].includes('بطاقة بيانات المندوب'));
  assert.ok(sent[0].includes(EMPLOYEE.name));
  assert.ok(!sent[0].includes(NATIONAL_ID));
  assert.ok(!sent[0].includes(PHONE));
});

test('the card shows national id and phone with the sensitive-data permission', async () => {
  const { sent } = await runConsole({ text: '/find سالم' });
  assert.ok(sent[0].includes(NATIONAL_ID));
  assert.ok(sent[0].includes(PHONE));
});

test('the multiple-results list hides identifiers and points at the record id without the permission', async () => {
  const other = { ...EMPLOYEE, id: '44444444-4444-4444-8444-444444444444', name: 'سالم الثاني' };
  const client = consoleClient({
    permissions: { employees: { can_view: true, can_edit: false } },
    employees: [EMPLOYEE, other],
  });
  const { sent } = await runConsole({ text: '/find سالم', client });
  assert.ok(sent[0].includes('تم العثور على 2'));
  assert.ok(!sent[0].includes(NATIONAL_ID));
  assert.ok(!sent[0].includes(PHONE));
  assert.ok(sent[0].includes(`/find ${EMPLOYEE.id}`));
});

test('a digits-only search cannot probe national ids or phones without the permission', async () => {
  const client = consoleClient({ permissions: { employees: { can_view: true, can_edit: false } } });
  const { sent } = await runConsole({ text: `/find ${NATIONAL_ID}`, client });
  assert.ok(!sent[0].includes(EMPLOYEE.name));
  assert.ok(!client.tablesRead.includes('employees'));
});

/** A query of any shape; awaiting it yields no rows and a count of 4. */
function dataQuery(rows = []) {
  const query = new Proxy({}, {
    get(_target, property) {
      if (property === 'then') {
        return (resolve, reject) => Promise.resolve({ data: rows, count: 4, error: null }).then(resolve, reject);
      }
      return () => query;
    },
  });
  return query;
}

/** The count-answering stats client, with the sender's actor rows from consoleClient. */
function statsClient(options, { riderRows = [] } = {}) {
  const actor = consoleClient(options);
  return {
    tablesRead: actor.tablesRead,
    rpc: actor.rpc,
    from(table) {
      if (['telegram_actor_mappings', 'profiles', 'user_permissions', 'user_roles'].includes(table)) return actor.from(table);
      return dataQuery(table === 'employees' ? riderRows : []);
    },
  };
}

const LIST_COMMANDS = [
  ['/stats', 'ملخص عمليات وصلة'],
  ['/pending', null],
  ['/riders', null],
  ['📊 ملخص اليوم', 'ملخص عمليات وصلة'],
  ['⏳ الطلبات المعلقة', null],
  ['🛵 المندوبين النشطين', null],
];

const DENIED_SENDERS = [
  ['an unlinked chat', { mapping: null }],
  ['an inactive profile', { profile: { id: SENDER_USER_ID, name: 'مدير', is_active: false } }],
  ['an account without the riders capability', { permissions: { employees: { can_view: false, can_edit: false } } }],
  ['an account with no permission row', { permissions: {} }],
];

for (const [command, expected] of LIST_COMMANDS) {
  for (const [label, options] of DENIED_SENDERS) {
    test(`${command} from ${label} is refused and reads no data`, async () => {
      const client = statsClient(options);
      const { sent } = await runConsole({ text: command, client, personal: true });
      assert.equal(sent.length, 1);
      assert.ok(sent[0].includes('غير مصرّح'));
      assert.deepEqual(client.tablesRead.filter((t) => !['telegram_actor_mappings', 'profiles', 'user_permissions', 'user_roles'].includes(t)), []);
    });
  }

  test(`${command} from a sender with the riders capability is answered`, async () => {
    const client = statsClient();
    const { sent } = await runConsole({ text: command, client, personal: true });
    assert.equal(sent.length, 1);
    assert.ok(!sent[0].includes('غير مصرّح'));
    if (expected) assert.ok(sent[0].includes(expected));
  });
}

test('/stats in the admin group needs the operations link', async () => {
  const noOps = statsClient({ mapping: { ...MAPPING, operations_enabled: false } });
  const refused = await runConsole({ text: '/stats', client: noOps, personal: false });
  assert.ok(refused.sent[0].includes('غير مصرّح'));
  const allowed = await runConsole({ text: '/stats', client: statsClient(), personal: false });
  assert.ok(allowed.sent[0].includes('ملخص عمليات وصلة'));
});

test('/stats is answered for an active Super Admin with no explicit row', async () => {
  const client = statsClient({
    permissions: {},
    profile: { id: SENDER_USER_ID, name: 'مدير', is_active: true, is_super_admin: true },
  });
  const { sent } = await runConsole({ text: '/stats', client });
  assert.ok(sent[0].includes('ملخص عمليات وصلة'));
});

test('/stats without a sender id is refused', async () => {
  const { sent } = await runConsole({ text: '/stats', client: statsClient(), from: null });
  assert.ok(sent[0].includes('غير مصرّح'));
});

const FUEL_COMMANDS = ['/import_km 2026-08', '/import_fuel 2026-08'];

for (const command of FUEL_COMMANDS) {
  test(`${command} is refused for an account holding only the riders capability`, async () => {
    const client = statsClient({ permissions: { employees: { can_view: true, can_edit: true } } });
    const { sent } = await runConsole({ text: command, client });
    assert.equal(sent.length, 1);
    assert.ok(sent[0].includes('غير مصرّح'));
  });

  test(`${command} is refused for an unlinked chat`, async () => {
    const { sent } = await runConsole({ text: command, client: statsClient({ mapping: null }) });
    assert.ok(sent[0].includes('غير مصرّح'));
  });
}

test('a workbook upload from an account without fuel.can_edit is refused before any import work', async () => {
  const client = statsClient({ permissions: { fuel: { can_view: true, can_edit: false } } });
  const calls = [];
  const outcome = await handleAdminConsole({
    adminClient: client,
    botToken: 'TEST_BOT_TOKEN',
    chatId: -100123456,
    fetchImpl: async (url, opts) => {
      calls.push(url);
      return { ok: true, json: async () => ({ ok: true, result: {} }), body: opts.body };
    },
    locale: 'ar',
    isAdminGroup: true,
    isAdminPersonal: false,
    message: {
      message_id: 1, chat: { id: -100123456 }, from: { id: SENDER_ID }, document: { file_id: 'f', file_name: 'fuel.xlsx' },
    },
  });
  assert.equal(outcome.handled, true);
  assert.equal(calls.length, 1);
  assert.ok(calls[0].includes('sendMessage'));
  assert.ok(!client.tablesRead.includes('telegram_pending_fuel_imports'));
});

const STATS = { date: '2026-08-15', dailyOrders: 12, activeRiders: 5, pendingRequests: 3 };

test('renderDailyStats keeps the summary text byte-identical to the previous console', () => {
  assert.equal(renderDailyStats(STATS, 'ar'), [
    '📊 ملخص عمليات وصلة اليوم (2026-08-15):',
    '📦 إجمالي الطلبات المسجلة: 12',
    '👥 المندوبين النشطين: 5',
    '⏳ الطلبات المعلقة: 3',
  ].join('\n'));
});

test('renderDailyStats keeps the detailed variant byte-identical', () => {
  assert.equal(renderDailyStats(STATS, 'ar', { variant: 'detailed' }), [
    '📊 إحصائيات العمليات والطلبات:',
    '📦 إجمالي الطلبات اليومية: 12',
    '👥 المندوبين النشطين: 5',
    '⏳ الطلبات المعلقة: 3',
    '',
    'للبحث عن طلبات مندوب محدد: اكتب اسمه أو اضغط 🔍 بحث عن مندوب.',
  ].join('\n'));
});

test('/stats and the summary button produce the same text', async () => {
  const viaCommand = await runConsole({ text: '/stats', client: statsClient() });
  const viaButton = await runConsole({ text: '📊 ملخص اليوم', client: statsClient() });
  assert.equal(viaCommand.sent[0], viaButton.sent[0]);
});

test('renderRiderSearch not-found texts are byte-identical, with and without the hint', () => {
  const result = { kind: 'not_found', query: 'x' };
  assert.equal(renderRiderSearch(result, 'ar'), '⚠️ لم يتم العثور على أي مندوب يطابق: x');
  assert.equal(
    renderRiderSearch(result, 'ar', { searchHint: true }),
    '⚠️ لم يتم العثور على أي مندوب يطابق: x\n\nأرسل الاسم أو رقم الإقامة للبحث.',
  );
  assert.equal(renderRiderSearch({ kind: 'empty' }, 'ar'), null);
});

test('renderRiderSearch defaults to hiding identifiers', () => {
  const single = { kind: 'single', employee: EMPLOYEE, vehicle: null, orderRow: null, latestDate: null, monthYear: '2026-08' };
  const hidden = renderRiderSearch(single, 'ar');
  assert.ok(!hidden.includes(NATIONAL_ID));
  assert.ok(!hidden.includes(PHONE));
  const shown = renderRiderSearch(single, 'ar', { showSensitive: true });
  assert.ok(shown.includes(NATIONAL_ID));
  assert.ok(shown.includes(PHONE));
});

const LINKED_RIDER = { id: 'r1', name: 'سالم', telegram_chat_id: '6325368626', status: 'active' };

for (const command of ['/riders', '🛵 المندوبين النشطين']) {
  test(`${command} hides chat ids from an account without the sensitive-data permission`, async () => {
    const client = statsClient({ permissions: { employees: { can_view: true, can_edit: false } } }, { riderRows: [LINKED_RIDER] });
    const { sent } = await runConsole({ text: command, client });
    assert.ok(sent[0].includes('سالم'));
    assert.ok(!sent[0].includes('6325368626'));
  });

  test(`${command} shows chat ids to an account with the sensitive-data permission`, async () => {
    const client = statsClient({}, { riderRows: [LINKED_RIDER] });
    const { sent } = await runConsole({ text: command, client });
    assert.ok(sent[0].includes('Chat ID: 6325368626'));
  });
}
