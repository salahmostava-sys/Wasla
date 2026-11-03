import assert from 'node:assert/strict';
import test from 'node:test';
import {
  configureTelegramRiderMenu,
  processTelegramUpdate,
  replyToUnimplementedRole,
  resolveTelegramWebhookOrigin,
  telegramOperationsAlertsHandler,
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
    select(columns) {
      tracker.selectedColumns.push(columns);
      return this;
    },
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
  const tracker = { filters: [], rpcCalls: [], tables: [], selectedColumns: [] };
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

test('only authorized admin chats may inspect Telegram usernames', async () => {
  const telegram = createTelegramFetch();
  await processTelegramUpdate({
    adminClient: createAdminClient(), settings,
    update: privateUpdate('/inspect @BotFather'), fetchImpl: telegram.fetchImpl,
  });
  assert.equal(telegram.calls.some(({ url }) => url.includes('/getChat')), false);

  const authorized = await processTelegramUpdate({
    adminClient: createAdminClient(), settings: { ...settings, admin_personal_chat_id: '123456789' },
    update: privateUpdate('/inspect @BotFather'), fetchImpl: telegram.fetchImpl,
  });
  assert.equal(authorized.handled, true);
  assert.equal(telegram.calls.filter(({ url }) => url.includes('/getChat')).length, 1);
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

test('a terminated rider is refused through the dispatcher, in the recorded language', async () => {
  const adminClient = createAdminClient({
    employees: [{ ...employee, sponsorship_status: 'terminated', preferred_language: 'en' }],
  });
  const telegram = createTelegramFetch();

  await processTelegramUpdate({ adminClient, settings, update: privateUpdate('/orders'), fetchImpl: telegram.fetchImpl });

  assert.equal(telegram.calls.length, 1);
  assert.match(telegram.calls[0].body.text, /not active/u);
  assert.equal(adminClient.tracker.rpcCalls.some(([name]) => name === 'rider_daily_notification_rows'), false);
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

/**
 * Locale resolution for the rider bot.
 *
 * Asserted through the message that actually reaches Telegram rather than through the
 * resolver, because the resolver already has its own unit tests in core/locale.test.js
 * and what T2a adds is the wiring: that the rider path resolves a locale at all, keeps
 * resolving it after the employee row is read, and renders through the server catalog.
 *
 * The unlinked welcome is the probe. It is the one rider message whose whole text comes
 * from the catalog, so a locale that failed to reach the render is visible in it.
 */
const localeUpdate = (languageCode) => {
  const update = privateUpdate('/start');
  if (languageCode === undefined) delete update.message.from.language_code;
  else update.message.from.language_code = languageCode;
  return update;
};

async function unlinkedReplyFor(update, employees = []) {
  const adminClient = createAdminClient({ employees });
  const telegram = createTelegramFetch();
  await processTelegramUpdate({
    adminClient, settings, update, fetchImpl: telegram.fetchImpl,
  });
  return telegram.calls[0].body.text;
}

test('a rider on an Arabic handset is answered in Arabic', async () => {
  const text = await unlinkedReplyFor(localeUpdate('ar-SA'));
  assert.match(text, /أهلاً بك في بوت وصلة/u);
  assert.doesNotMatch(text, /Welcome to the Wasla bot/u);
});

test('a rider on an English handset is answered in English', async () => {
  const text = await unlinkedReplyFor(localeUpdate('en-US'));
  assert.match(text, /Welcome to the Wasla bot/u);
  assert.match(text, /Activation steps/u);
  assert.doesNotMatch(text, /أهلاً بك/u);
});

test('an unknown or absent handset language falls back to Arabic, not to the key', async () => {
  for (const languageCode of [undefined, '', 'fr-FR', 'zz']) {
    const text = await unlinkedReplyFor(localeUpdate(languageCode));
    assert.match(text, /أهلاً بك في بوت وصلة/u);
    // A key that reached the reply verbatim is the failure mode telegramT() prefers
    // over throwing, so it has to be asserted against explicitly.
    assert.doesNotMatch(text, /rider\.welcome/u);
  }
});

test("the rider lookup asks for the employee's recorded language", async () => {
  // The resolver cannot prefer a column that was never selected, and a column left
  // out of the select reads as `undefined` — indistinguishable from a rider who has
  // no preference. So the select itself is the thing worth pinning.
  const adminClient = createAdminClient();
  const telegram = createTelegramFetch();
  await processTelegramUpdate({
    adminClient, settings, update: privateUpdate('/orders'), fetchImpl: telegram.fetchImpl,
  });
  assert.equal(adminClient.tracker.selectedColumns.some(
    (columns) => typeof columns === 'string' && columns.includes('preferred_language'),
  ), true);
});

/**
 * Runs a linked rider into a failing reply, which is where the locale re-resolved
 * from the employee row is actually rendered.
 *
 * It has to be a post-lookup message: everything the bot says BEFORE it knows who is
 * talking — the disabled notice, the throttle notice — cannot consult a column it has
 * not read yet, so those paths can only ever prove the handset-language step.
 */
async function replyFailureTextFor(preferredLanguage, languageCode) {
  const adminClient = createAdminClient({
    employees: [{ ...employee, preferred_language: preferredLanguage }],
  });
  const baseRpc = adminClient.rpc.bind(adminClient);
  adminClient.rpc = async (name, args) => {
    if (name === 'rider_daily_notification_rows') throw new Error('order figures unavailable');
    return baseRpc(name, args);
  };
  const telegram = createTelegramFetch();
  const update = privateUpdate('/orders');
  if (languageCode !== undefined) update.message.from.language_code = languageCode;

  await processTelegramUpdate({
    adminClient, settings, update, fetchImpl: telegram.fetchImpl,
  });
  return telegram.calls.at(-1).body.text;
}

test("a linked rider's recorded language decides when the handset says nothing", async () => {
  assert.match(await replyFailureTextFor('en', undefined), /could not be completed/u);
  assert.match(await replyFailureTextFor('ar', undefined), /تعذر تنفيذ طلبك/u);
});

test('a handset language outranks the recorded language, which is why it is asked for last', async () => {
  // §27's priority, and the reason it is that way round: the column is often a data
  // entry default nobody revisited, while the handset is current.
  assert.match(await replyFailureTextFor('ar', 'en-US'), /could not be completed/u);
});

test('a throttled rider is told so in their own language', async () => {
  const throttled = createAdminClient();
  throttled.rpc = async (name) => {
    if (name === 'enforce_rate_limit') return { data: [{ allowed: false, remaining: 0 }], error: null };
    throw new Error(`Unexpected RPC: ${name}`);
  };
  const telegram = createTelegramFetch();
  await processTelegramUpdate({
    adminClient: throttled,
    settings,
    update: localeUpdate('en-GB'),
    fetchImpl: telegram.fetchImpl,
  });
  assert.match(telegram.calls[0].body.text, /Too many requests/u);
});

test('a disabled service refuses in the sender language', async () => {
  const telegram = createTelegramFetch();
  await processTelegramUpdate({
    adminClient: createAdminClient(),
    settings: { ...settings, enabled: false },
    update: localeUpdate('en-US'),
    fetchImpl: telegram.fetchImpl,
  });
  assert.match(telegram.calls[0].body.text, /temporarily disabled/u);
});

test('a chat linked to two employees is refused without naming either of them', async () => {
  const text = await unlinkedReplyFor(
    localeUpdate('en-US'),
    [employee, { ...employee, id: '00000000-0000-4000-8000-000000000001', name: 'محمد حسن' }],
  );
  assert.match(text, /could not be identified/u);
  assert.doesNotMatch(text, /أحمد علي|محمد حسن/u);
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
  // The daily actions lead, matching the keyboard. The SET is unchanged from before
  // bilingual registration — asserted as a sorted comparison further down, so a command
  // dropped during the reorder cannot hide behind the new order.
  const expectedCommands = [
    'start', 'menu',
    'checkin', 'checkout',
    'orders', 'month', 'target',
    'attendance', 'attendance_fix',
    'vehicle', 'fault',
    'documents', 'violations',
    'performance', 'review', 'ranking',
    'iban',
    // T3: profile / request-update / my-requests, and the 7 stateless
    // single-message commands they lead to.
    'profile', 'requestupdate', 'myrequests',
    'name', 'phone', 'language',
    'idphoto', 'iqama', 'license', 'personalphoto',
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
    // setWebhook, then the rider command list once per language, then the group list.
    assert.equal(telegram.calls.length, 4, tokenCase.name);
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

    // Default registration: no language_code, so it is what a rider on any handset
    // language other than English is shown.
    const [arabicRegistration, englishRegistration] = [telegram.calls[1], telegram.calls[2]];
    assert.match(arabicRegistration.url, /setMyCommands$/u);
    assert.deepEqual(arabicRegistration.body.scope, { type: 'all_private_chats' });
    assert.equal('language_code' in arabicRegistration.body, false, tokenCase.name);
    assert.deepEqual(
      arabicRegistration.body.commands.map(({ command }) => command),
      expectedCommands,
      tokenCase.name,
    );

    assert.match(englishRegistration.url, /setMyCommands$/u);
    assert.deepEqual(englishRegistration.body.scope, { type: 'all_private_chats' });
    assert.equal(englishRegistration.body.language_code, 'en', tokenCase.name);

    // The command NAMES must be identical across languages: a rider whose handset
    // language and Wasla language disagree still needs every command to work.
    assert.deepEqual(
      englishRegistration.body.commands.map(({ command }) => command),
      arabicRegistration.body.commands.map(({ command }) => command),
      tokenCase.name,
    );
    // …and the descriptions must actually differ, or one of the two registrations is
    // silently shipping the wrong language.
    assert.notDeepEqual(
      englishRegistration.body.commands.map(({ description }) => description),
      arabicRegistration.body.commands.map(({ description }) => description),
      tokenCase.name,
    );
    for (const { description } of englishRegistration.body.commands) {
      assert.doesNotMatch(description, /[\u0600-\u06FF]/u, `English description was Arabic: ${description}`);
    }
    for (const { description } of arabicRegistration.body.commands) {
      assert.match(description, /[\u0600-\u06FF]/u, `Arabic description was not Arabic: ${description}`);
    }

    assert.match(telegram.calls[3].url, /setMyCommands$/u);
    assert.deepEqual(telegram.calls[3].body.scope, { type: 'all_group_chats' });
    assert.deepEqual(telegram.calls[3].body.commands.map(({ command }) => command), ['import_fuel', 'import_km']);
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

/**
 * T2 hardening follow-up (T3 section 57.B): a LINKED rider's own `/menu` (and
 * `/start`) reply, in both bot-supported languages, end to end through
 * processTelegramUpdate — not just the label-matching unit tests in
 * riderMenu.js, which never render the full welcome text or a real keyboard
 * payload. Also pins the T3 fix in riderMenuVisibleActions(): the welcome text
 * must list only what actually has a keyboard button, never the 7 command-only
 * T3 actions (/name, /iqama, …) that were added to RIDER_MENU_ACTIONS for label
 * matching but were deliberately never given a button.
 */
for (const [preferredLanguage, expectations] of [
  ['ar', { greeting: /أهلاً بك يا أحمد علي/u, hint: /لا تحتاج لفتح قائمة تيليجرام/u, notGreeting: /Welcome to the Wasla bot/u }],
  ['en', { greeting: /Welcome to the Wasla bot, أحمد علي/u, hint: /No need to open the Telegram side menu/u, notGreeting: /أهلاً بك يا/u }],
]) {
  test(`a linked rider's /menu reply renders the ${preferredLanguage} welcome and keyboard, with no command-only bullets`, async () => {
    const adminClient = createAdminClient({ employees: [{ ...employee, preferred_language: preferredLanguage }] });
    const telegram = createTelegramFetch();

    await processTelegramUpdate({
      adminClient, settings, update: privateUpdate('/menu'), fetchImpl: telegram.fetchImpl,
    });

    assert.equal(telegram.calls.length, 1);
    const { text, reply_markup: replyMarkup } = telegram.calls[0].body;
    assert.match(text, expectations.greeting);
    assert.match(text, expectations.hint);
    assert.doesNotMatch(text, expectations.notGreeting);

    // The keyboard itself renders, in the same language.
    assert.ok(Array.isArray(replyMarkup?.keyboard) && replyMarkup.keyboard.length > 0);
    const buttonLabels = replyMarkup.keyboard.flat().map((button) => button.text);
    const expectedIban = preferredLanguage === 'en' ? '🏦 Update IBAN' : '🏦 تحديث الآيبان';
    assert.ok(buttonLabels.includes(expectedIban), `keyboard is missing the ${preferredLanguage} IBAN button`);

    // The bullet list mirrors the keyboard exactly: T3's 7 command-only actions
    // (reachable only via /name, /iqama, etc.) must never appear as a bullet for
    // a button that does not exist.
    for (const commandOnlyLabel of [
      preferredLanguage === 'en' ? '✏️ Change Name' : '✏️ تغيير الاسم',
      preferredLanguage === 'en' ? '🪪 Update ID' : '🪪 تحديث الهوية',
    ]) {
      assert.doesNotMatch(text, new RegExp(commandOnlyLabel.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'), 'u'));
      assert.ok(!buttonLabels.includes(commandOnlyLabel));
    }

    // But the new T3 buttons that DO have a real keyboard slot are present.
    const expectedProfile = preferredLanguage === 'en' ? '👤 My Profile' : '👤 بياناتي';
    assert.ok(buttonLabels.includes(expectedProfile));
  });
}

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

function cronResponse() {
  const state = { statusCode: 200, body: null };
  return {
    state,
    status(code) { state.statusCode = code; return this; },
    json(body) { state.body = body; return this; },
  };
}

for (const [name, handler] of [
  ['rider', telegramRiderAlertsHandler],
  ['operations', telegramOperationsAlertsHandler],
]) {
  test(`${name} alerts cron answers a 5xx with a fixed message, not the internal error text`, async () => {
    const original = process.env.CRON_SECRET;
    delete process.env.CRON_SECRET;
    try {
      const res = cronResponse();
      await handler({ method: 'GET', headers: { authorization: 'Bearer anything' } }, res);
      assert.equal(res.state.statusCode, 503);
      assert.equal(res.state.body.error, 'Internal server error');
      assert.doesNotMatch(JSON.stringify(res.state.body), /CRON_SECRET/u);
    } finally {
      if (original !== undefined) process.env.CRON_SECRET = original;
    }
  });

  test(`${name} alerts cron rejects a non-ASCII authorization header with 401, not 500`, async () => {
    const original = process.env.CRON_SECRET;
    process.env.CRON_SECRET = 'cron-secret';
    try {
      // Same UTF-16 length as "Bearer cron-secret" but more UTF-8 bytes, which
      // made timingSafeEqual throw RangeError and the handler answer 500.
      const res = cronResponse();
      await handler({ method: 'GET', headers: { authorization: 'Bearer cron-secreé' } }, res);
      assert.equal(res.state.statusCode, 401);
    } finally {
      if (original === undefined) delete process.env.CRON_SECRET;
      else process.env.CRON_SECRET = original;
    }
  });
}

test('webhook secret comparison rejects multi-byte input of the same length instead of throwing', () => {
  const secret = telegramWebhookSecret('bot-token', 'service-role-key');
  const sameLengthMultiByte = `${secret.slice(0, -1)}é`;
  assert.equal(sameLengthMultiByte.length, secret.length);
  assert.equal(webhookSecretMatches(sameLengthMultiByte, secret), false);
});
