import assert from 'node:assert/strict';
import test from 'node:test';
import {
  configureTelegramRiderMenu,
  processTelegramUpdate,
  replyToUnimplementedRole,
  resolveTelegramWebhookOrigin,
  telegramRiderAlertsHandler,
  telegramWebhookSecret,
  webhookSecretMatches,
} from './telegramWebhook.js';

test('unimplemented role replies are rate limited before Telegram is called', async () => {
  const rpcCalls = [];
  const adminClient = {
    async rpc(name, args) {
      rpcCalls.push([name, args]);
      return { data: [{ allowed: false, remaining: 0 }], error: null };
    },
  };
  let sends = 0;
  await replyToUnimplementedRole({
    adminClient,
    botToken: '123456789:test-token',
    update: {
      message: {
        chat: { id: -100123, type: 'supergroup' },
        from: { id: 555 },
      },
    },
    outcome: {
      role: 'operations',
      groupMode: 'en',
      messageKey: 'common.not_available',
    },
    sendMessage: async () => { sends += 1; },
  });
  assert.equal(sends, 0);
  assert.equal(rpcCalls.length, 1);
  assert.equal(rpcCalls[0][0], 'enforce_rate_limit');
  assert.match(rpcCalls[0][1].p_key, /^telegram_unimplemented_role_operations:/);
});

const employee = {
  id: '8d3f7444-7e9c-4f11-87aa-d92726b2dede',
  name: 'أحمد علي',
  status: 'active',
  telegram_notifications_enabled: true,
};

function createQuery(result, tracker) {
  const query = {
    select() { return this; },
    eq(field, value) {
      tracker.filters.push([field, value]);
      return this;
    },
    order() { return this; },
    limit() { return this; },
    maybeSingle() { return Promise.resolve(result); },
    then(resolve, reject) { return Promise.resolve(result).then(resolve, reject); },
  };
  return query;
}

function createAdminClient(options = {}) {
  const tracker = { filters: [], rpcCalls: [], tables: [] };
  const client = {
    tracker,
    from(table) {
      tracker.tables.push(table);
      if (table === 'employees') {
        return createQuery({ data: options.employees ?? [employee], error: null }, tracker);
      }
      if (table === 'daily_orders') {
        return createQuery({ data: options.latestOrder ?? { date: '2026-07-31' }, error: null }, tracker);
      }
      throw new Error(`Unexpected table: ${table}`);
    },
    async rpc(name, args) {
      tracker.rpcCalls.push([name, args]);
      if (name === 'enforce_rate_limit') return { data: [{ allowed: true }], error: null };
      if (name === 'record_telegram_bot_activity') return { data: true, error: null };
      if (name === 'rider_daily_notification_rows') {
        return {
          data: [{
            employee_id: employee.id,
            employee_name: employee.name,
            daily_orders: 24,
            month_total: 480,
            target_orders: 500,
          }],
          error: null,
        };
      }
      throw new Error(`Unexpected RPC: ${name}`);
    },
  };
  return client;
}

function createTelegramFetch() {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    return { ok: true, json: async () => ({ ok: true, result: { message_id: 42 } }) };
  };
  return { calls, fetchImpl };
}

const settings = { bot_token: '123456789:valid-test-token', enabled: true };
const privateUpdate = (text) => ({
  update_id: 100,
  message: {
    message_id: 10,
    chat: { id: 123456789, type: 'private' },
    from: { id: 123456789, username: 'ahmed_rider' },
    text,
  },
});

test('rider asks for orders and receives the latest recorded business day, not today', async () => {
  const adminClient = createAdminClient();
  const telegram = createTelegramFetch();

  await processTelegramUpdate({
    adminClient,
    settings,
    update: privateUpdate('/orders'),
    fetchImpl: telegram.fetchImpl,
  });

  const reportCall = adminClient.tracker.rpcCalls.find(([name]) => name === 'rider_daily_notification_rows');
  const activityCall = adminClient.tracker.rpcCalls.find(([name]) => name === 'record_telegram_bot_activity');
  assert.equal(reportCall[1].p_date, '2026-07-31');
  assert.deepEqual(activityCall[1], {
    p_employee_id: employee.id,
    p_update_id: 100,
    p_telegram_chat_id: 123456789,
    p_action: 'orders',
    p_telegram_username: 'ahmed_rider',
  });
  assert.match(telegram.calls[0].body.text, /31-07-2026/u);
  assert.match(telegram.calls[0].body.text, /24 طلب/u);
  assert.match(telegram.calls[0].body.text, /480 طلب/u);
  assert.equal(telegram.calls[0].body.reply_markup.is_persistent, true);
});

test('rider can request an explicit real date without replacing it with the latest date', async () => {
  const adminClient = createAdminClient();
  const telegram = createTelegramFetch();

  await processTelegramUpdate({
    adminClient,
    settings,
    update: privateUpdate('/orders 2026-07-15'),
    fetchImpl: telegram.fetchImpl,
  });

  const reportCall = adminClient.tracker.rpcCalls.find(([name]) => name === 'rider_daily_notification_rows');
  assert.equal(reportCall[1].p_date, '2026-07-15');
  assert.equal(adminClient.tracker.tables.includes('daily_orders'), false);
  assert.match(telegram.calls[0].body.text, /15-07-2026/u);
});

test('target command reports the stored target and calculated remaining orders', async () => {
  const adminClient = createAdminClient();
  const telegram = createTelegramFetch();

  await processTelegramUpdate({
    adminClient,
    settings,
    update: privateUpdate('/target'),
    fetchImpl: telegram.fetchImpl,
  });

  assert.match(telegram.calls[0].body.text, /500 طلب/u);
  assert.match(telegram.calls[0].body.text, /المتبقي: 20 طلب/u);
});

test('an absconded rider cannot use Telegram self-service even before database synchronization', async () => {
  const adminClient = createAdminClient({
    employees: [{ ...employee, sponsorship_status: 'absconded', telegram_notifications_enabled: true }],
  });
  const telegram = createTelegramFetch();

  await processTelegramUpdate({
    adminClient,
    settings,
    update: privateUpdate('/orders'),
    fetchImpl: telegram.fetchImpl,
  });

  assert.equal(telegram.calls.length, 1);
  assert.equal(adminClient.tracker.rpcCalls.some(([name]) => name === 'rider_daily_notification_rows'), false);
});

test('an unlinked Telegram account receives its chat id but never order figures', async () => {
  const adminClient = createAdminClient({ employees: [] });
  const telegram = createTelegramFetch();

  await processTelegramUpdate({
    adminClient,
    settings,
    update: privateUpdate('/orders'),
    fetchImpl: telegram.fetchImpl,
  });

  assert.match(telegram.calls[0].body.text, /123456789/u);
  assert.equal(adminClient.tracker.rpcCalls.some(([name]) => name === 'rider_daily_notification_rows'), false);
  assert.equal(adminClient.tracker.rpcCalls.some(([name]) => name === 'record_telegram_bot_activity'), false);
});

test('group messages are ignored so one rider cannot expose figures in a shared chat', async () => {
  const adminClient = createAdminClient();
  const telegram = createTelegramFetch();
  const update = privateUpdate('/orders');
  update.message.chat.type = 'group';

  const result = await processTelegramUpdate({ adminClient, settings, update, fetchImpl: telegram.fetchImpl });

  assert.deepEqual(result, { ignored: true });
  assert.equal(telegram.calls.length, 0);
  assert.equal(adminClient.tracker.rpcCalls.length, 0);
});

test('webhook authentication accepts only the exact derived secret', () => {
  const secret = telegramWebhookSecret('bot-token', 'service-role-key');
  const replacement = secret.endsWith('0') ? '1' : '0';
  assert.equal(webhookSecretMatches(secret, secret), true);
  assert.equal(webhookSecretMatches(`${secret.slice(0, -1)}${replacement}`, secret), false);
  assert.equal(webhookSecretMatches('short', secret), false);
});

test('menu activation uses the canonical rider token for webhook and commands', async () => {
  const expectedCommands = [
    'start', 'menu', 'orders', 'month', 'target',
    'checkin', 'checkout',
    'vehicle', 'fault', 'attendance', 'attendance_fix', 'documents', 'violations', 'performance',
    'review', 'ranking', 'iban',
  ];

  const cases = [
    { name: 'database only', settings: { bot_token: 'database-token' }, env: {}, expected: 'database-token' },
    { name: 'environment only', settings: {}, env: { TELEGRAM_RIDER_BOT_TOKEN: 'env-token' }, expected: 'env-token' },
    { name: 'equal values', settings: { bot_token: 'same-token' }, env: { TELEGRAM_RIDER_BOT_TOKEN: 'same-token' }, expected: 'same-token' },
    { name: 'environment overrides database', settings: { bot_token: 'database-token' }, env: { TELEGRAM_RIDER_BOT_TOKEN: 'env-token' }, expected: 'env-token' },
  ];

  for (const tokenCase of cases) {
    const telegram = createTelegramFetch();
    // eslint-disable-next-line no-await-in-loop -- each precedence case is isolated
    const result = await configureTelegramRiderMenu({
      settings: tokenCase.settings,
      env: tokenCase.env,
      webhookOrigin: 'https://wasla.example',
      fetchImpl: telegram.fetchImpl,
      serviceRoleKey: 'service-role-key',
    });

    assert.equal(result.webhook_url, 'https://wasla.example/api/telegram-webhook', tokenCase.name);
    assert.equal(telegram.calls.length, 3, tokenCase.name);
    for (const call of telegram.calls) {
      assert.ok(call.url.includes(`/bot${tokenCase.expected}/`), tokenCase.name);
    }
    assert.match(telegram.calls[0].url, /setWebhook$/u);
    assert.equal(telegram.calls[0].body.url, result.webhook_url);
    assert.equal(
      telegram.calls[0].body.secret_token,
      telegramWebhookSecret(tokenCase.expected, 'service-role-key'),
      tokenCase.name,
    );
    assert.deepEqual(telegram.calls[0].body.allowed_updates, ['message', 'callback_query']);
    assert.match(telegram.calls[1].url, /setMyCommands$/u);
    assert.deepEqual(telegram.calls[1].body.scope, { type: 'all_private_chats' });
    assert.deepEqual(telegram.calls[1].body.commands.map(({ command }) => command), expectedCommands);
    assert.match(telegram.calls[2].url, /setMyCommands$/u);
    assert.deepEqual(telegram.calls[2].body.scope, { type: 'all_group_chats' });
    assert.deepEqual(telegram.calls[2].body.commands.map(({ command }) => command), ['import_fuel', 'import_km']);
    assert.deepEqual(result.commands, expectedCommands);
  }
});

test('webhook activation trusts only an explicit HTTPS deployment origin', () => {
  const originalExplicit = process.env.TELEGRAM_WEBHOOK_ORIGIN;
  const originalVercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  try {
    delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
    process.env.TELEGRAM_WEBHOOK_ORIGIN = 'http://unsafe.example';
    assert.throws(() => resolveTelegramWebhookOrigin(), /TELEGRAM_WEBHOOK_ORIGIN/u);

    process.env.TELEGRAM_WEBHOOK_ORIGIN = 'https://wasla.example/path-is-ignored';
    assert.equal(resolveTelegramWebhookOrigin(), 'https://wasla.example');
  } finally {
    if (originalExplicit === undefined) delete process.env.TELEGRAM_WEBHOOK_ORIGIN;
    else process.env.TELEGRAM_WEBHOOK_ORIGIN = originalExplicit;
    if (originalVercel === undefined) delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
    else process.env.VERCEL_PROJECT_PRODUCTION_URL = originalVercel;
  }
});

test('scheduled rider alerts reject non-GET and unauthenticated requests before database access', async () => {
  const original = process.env.CRON_SECRET;
  process.env.CRON_SECRET = 'cron-test-secret';
  const response = () => {
    const state = { statusCode: 200, body: null };
    return {
      state,
      status(code) { state.statusCode = code; return this; },
      json(body) { state.body = body; return this; },
    };
  };
  try {
    const wrongMethod = response();
    await telegramRiderAlertsHandler({ method: 'POST', headers: {} }, wrongMethod);
    assert.equal(wrongMethod.state.statusCode, 405);

    const unauthorized = response();
    await telegramRiderAlertsHandler({ method: 'GET', headers: {} }, unauthorized);
    assert.equal(unauthorized.state.statusCode, 401);
  } finally {
    if (original === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = original;
  }
});
