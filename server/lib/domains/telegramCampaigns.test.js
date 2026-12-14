import test from 'node:test';
import assert from 'node:assert/strict';

import { executeTelegramCampaignAction, attributeCampaignResponse } from './telegramCampaigns.js';

/**
 * T3 data-update campaigns: targeting is resolved once at creation, the
 * server-side allowlist is enforced regardless of what the client sent, and
 * sending never invents a fake 100% — every recipient ends sent/failed/skipped.
 */

function makeTable(rows, { insertResult, updateErrorFor } = {}) {
  const state = { rows, inserted: [], updated: [] };
  const newBuilder = () => {
    const filters = {};
    const builder = {
      select() { return builder; },
      eq(column, value) { filters[column] = value; return builder; },
      is(column, value) { filters[`${column}__is`] = value; return builder; },
      in(column, values) { filters[`${column}__in`] = values; return builder; },
      not() { return builder; },
      order() { return builder; },
      limit() { return builder; },
      range() { return builder; },
      insert(payload) {
        state.inserted.push(payload);
        return {
          select: () => ({
            single: async () => (insertResult ?? { data: { id: 'campaign-1', ...payload }, error: null }),
          }),
        };
      },
      update(payload) {
        state.updated.push(payload);
        const updateFilters = {};
        const updateBuilder = {
          eq(column, value) { updateFilters[column] = value; return updateBuilder; },
          select() {
            return {
              async maybeSingle() {
                const match = state.rows.find((row) => matchesFilters(row, updateFilters));
                if (match) Object.assign(match, payload);
                return { data: match ? { id: match.id } : null, error: null };
              },
            };
          },
          then(resolve) {
            const error = updateErrorFor?.(payload) ?? null;
            if (error) { resolve({ error }); return; }
            const matches = state.rows.filter((row) => matchesFilters(row, updateFilters));
            matches.forEach((row) => Object.assign(row, payload));
            resolve({ error: null });
          },
        };
        return updateBuilder;
      },
      async maybeSingle() {
        const match = state.rows.find((row) => matchesFilters(row, filters));
        return { data: match ?? null, error: null };
      },
      then(resolve) {
        const matched = state.rows.filter((row) => matchesFilters(row, filters));
        return resolve({ data: matched, error: null });
      },
    };
    return builder;
  };
  return { builder: newBuilder, state };
}

function matchesFilters(row, filters) {
  return Object.entries(filters).every(([key, value]) => {
    if (key.endsWith('__is')) return true;
    if (key.endsWith('__in')) return value.includes(row[key.replace('__in', '')]);
    return row[key] === value;
  });
}

function createAdminClient(tables) {
  const auditLog = tables.admin_action_log ?? makeTable([]);
  return {
    from(table) {
      if (table === 'admin_action_log') return auditLog.builder();
      if (!tables[table]) throw new Error(`Unexpected table: ${table}`);
      return tables[table].builder();
    },
  };
}

test('campaign_create rejects a field outside the allowlist rather than passing it through', async () => {
  const employeesTable = makeTable([
    { id: 'e1', telegram_chat_id: '111', status: 'active', sponsorship_status: 'not_sponsored', telegram_notifications_enabled: true },
  ]);
  const campaignsTable = makeTable([]);
  const recipientsTable = makeTable([]);
  const client = createAdminClient({
    employees: employeesTable, telegram_data_campaigns: campaignsTable, telegram_campaign_recipients: recipientsTable,
  });

  const result = await executeTelegramCampaignAction(client, {}, {
    action: 'campaign_create',
    title: 'Test',
    requested_fields: ['name', 'ssn', 'phone'],
    requested_documents: ['iqama', 'passport'],
    target_mode: 'all',
  }, { actorUserId: 'admin-1' });

  const inserted = campaignsTable.state.inserted[0];
  assert.deepEqual(inserted.requested_fields, ['name', 'phone']);
  assert.deepEqual(inserted.requested_documents, ['iqama']);
  assert.equal(result.eligible, 1);
});

test('campaign_create refuses a request asking for nothing at all', async () => {
  const client = createAdminClient({
    telegram_data_campaigns: makeTable([]),
    employees: makeTable([]),
    telegram_campaign_recipients: makeTable([]),
  });
  await assert.rejects(
    () => executeTelegramCampaignAction(client, {}, {
      action: 'campaign_create', title: 'Empty', requested_fields: ['ssn'], target_mode: 'all',
    }, { actorUserId: 'admin-1' }),
    (error) => error.status === 400,
  );
});

test('campaign_send renders the message in each rider\'s own language, never bilingual', async () => {
  const campaignsTable = makeTable([
    { id: 'camp-lang', status: 'draft', requested_fields: ['name', 'phone'], requested_documents: ['iqama'], started_at: null },
  ]);
  const recipientsTable = makeTable([
    { id: 'r1', employee_id: 'e-ar', campaign_id: 'camp-lang', delivery_status: 'pending' },
    { id: 'r2', employee_id: 'e-en', campaign_id: 'camp-lang', delivery_status: 'pending' },
  ]);
  const employeesTable = makeTable([
    { id: 'e-ar', name: 'Rider AR', telegram_chat_id: '111', status: 'active', sponsorship_status: 'not_sponsored', telegram_notifications_enabled: true, preferred_language: 'ar' },
    { id: 'e-en', name: 'Rider EN', telegram_chat_id: '222', status: 'active', sponsorship_status: 'not_sponsored', telegram_notifications_enabled: true, preferred_language: 'en' },
  ]);
  const client = createAdminClient({
    telegram_data_campaigns: campaignsTable, telegram_campaign_recipients: recipientsTable, employees: employeesTable,
  });

  const sentTexts = [];
  const originalFetch = global.fetch;
  global.fetch = async (url, opts) => {
    sentTexts.push(JSON.parse(opts.body).text);
    return { ok: true, json: async () => ({ ok: true, result: { message_id: 1 } }) };
  };
  try {
    await executeTelegramCampaignAction(client, { bot_token: 'T', enabled: true }, { action: 'campaign_send', campaign_id: 'camp-lang' }, {});
    assert.equal(sentTexts.length, 2);
    const arabicText = sentTexts.find((text) => text.includes('مطلوب تحديث بياناتك'));
    const englishText = sentTexts.find((text) => text.includes('Data Update Required'));
    assert.ok(arabicText, 'expected one message rendered in Arabic');
    assert.ok(englishText, 'expected one message rendered in English');
    assert.doesNotMatch(arabicText, /Data Update Required|Name|Phone number/u, 'Arabic rider must not see English lines mixed in');
    assert.doesNotMatch(englishText, /مطلوب تحديث بياناتك|الاسم|رقم الجوال/u, 'English rider must not see Arabic lines mixed in');
  } finally {
    global.fetch = originalFetch;
  }
});

test('campaign_send writes a sanitized actor-attributed launch audit even with no recipients', async () => {
  const campaignsTable = makeTable([
    { id: 'camp-audit', status: 'draft', requested_fields: ['name'], requested_documents: [], started_at: null },
  ]);
  const auditLog = makeTable([]);
  const client = createAdminClient({
    telegram_data_campaigns: campaignsTable,
    telegram_campaign_recipients: makeTable([]),
    employees: makeTable([]),
    admin_action_log: auditLog,
  });

  const result = await executeTelegramCampaignAction(
    client,
    { bot_token: 'T', enabled: true },
    { action: 'campaign_send', campaign_id: 'camp-audit' },
    { actorUserId: 'admin-1' },
  );

  assert.deepEqual(result, { campaign_id: 'camp-audit', sent: 0, failed: 0, skipped: 0 });
  assert.deepEqual(auditLog.state.inserted, [{
    user_id: 'admin-1',
    action: 'telegram_campaign_delivery_completed',
    table_name: 'telegram_data_campaigns',
    record_id: 'camp-audit',
    meta: { sent: 0, failed: 0, skipped: 0 },
  }]);
  assert.doesNotMatch(JSON.stringify(auditLog.state.inserted), /bot_token|webhook|message|api\.telegram/iu);
});

test('campaign_send does not write a completion audit when completion persistence fails', async () => {
  const campaignsTable = makeTable([
    { id: 'camp-persist', status: 'draft', requested_fields: ['name'], requested_documents: [], started_at: null },
  ], { updateErrorFor: (payload) => payload.status === 'completed' ? { message: 'completion write failed' } : null });
  const auditLog = makeTable([]);
  const client = createAdminClient({
    telegram_data_campaigns: campaignsTable,
    telegram_campaign_recipients: makeTable([]),
    employees: makeTable([]),
    admin_action_log: auditLog,
  });

  await assert.rejects(
    () => executeTelegramCampaignAction(
      client,
      { bot_token: 'T', enabled: true },
      { action: 'campaign_send', campaign_id: 'camp-persist' },
      { actorUserId: 'admin-1' },
    ),
    /completion write failed/u,
  );
  assert.deepEqual(auditLog.state.inserted, []);
});

test('campaign_send tallies sent/failed/skipped and never fakes a full success', async () => {
  const campaignsTable = makeTable([
    { id: 'camp-1', status: 'draft', requested_fields: ['name'], requested_documents: [], started_at: null },
  ]);
  const recipientsTable = makeTable([
    { id: 'r1', employee_id: 'e1', campaign_id: 'camp-1', delivery_status: 'pending' },
    { id: 'r2', employee_id: 'e2', campaign_id: 'camp-1', delivery_status: 'pending' },
    { id: 'r3', employee_id: 'e3', campaign_id: 'camp-1', delivery_status: 'pending' },
  ]);
  const employeesTable = makeTable([
    { id: 'e1', name: 'Rider One', telegram_chat_id: '111', status: 'active', sponsorship_status: 'not_sponsored', telegram_notifications_enabled: true, preferred_language: 'ar' },
    { id: 'e2', name: 'Rider Two', telegram_chat_id: null, status: 'active', sponsorship_status: 'not_sponsored', telegram_notifications_enabled: true },
    // e3 deliberately absent from employees -> "unknown_employee" skip path.
  ]);

  const client = createAdminClient({
    telegram_data_campaigns: campaignsTable,
    telegram_campaign_recipients: recipientsTable,
    employees: employeesTable,
  });

  let fetchCalls = 0;
  const originalFetch = global.fetch;
  global.fetch = async () => {
    fetchCalls += 1;
    return { ok: true, json: async () => ({ ok: true, result: { message_id: 1 } }) };
  };
  try {
    const result = await executeTelegramCampaignAction(
      client, { bot_token: 'TEST', enabled: true },
      { action: 'campaign_send', campaign_id: 'camp-1' },
      {},
    );
    assert.equal(result.sent, 1, 'only the one linked+eligible rider is actually sent to');
    assert.equal(result.skipped, 2, 'the unlinked rider and the unknown employee are both skipped, not silently dropped');
    assert.equal(fetchCalls, 1);
  } finally {
    global.fetch = originalFetch;
  }
});

test('campaign_send refuses to re-send an already-completed campaign', async () => {
  const client = createAdminClient({
    telegram_data_campaigns: makeTable([{ id: 'camp-2', status: 'completed' }]),
    telegram_campaign_recipients: makeTable([]),
    employees: makeTable([]),
  });
  await assert.rejects(
    () => executeTelegramCampaignAction(client, { bot_token: 'TEST', enabled: true }, { action: 'campaign_send', campaign_id: 'camp-2' }, {}),
    (error) => error.status === 409,
  );
});

test('attributeCampaignResponse tags a request only when the campaign actually asked for that exact field', async () => {
  const recipientsTable = makeTable([
    {
      id: 'rec-1', campaign_id: 'camp-3', employee_id: 'e5', responded_at: null,
      telegram_data_campaigns: { requested_fields: ['phone'], requested_documents: [], status: 'sending' },
    },
  ]);
  const client = createAdminClient({ telegram_campaign_recipients: recipientsTable });

  // Rider submits a name_change, but the campaign only asked for phone — no match.
  const noMatch = await attributeCampaignResponse(client, 'e5', 'name_change');
  assert.equal(noMatch, null);

  const match = await attributeCampaignResponse(client, 'e5', 'phone_change');
  assert.equal(match, 'camp-3');
  assert.equal(recipientsTable.state.updated.length, 1);
  assert.ok('responded_at' in recipientsTable.state.updated[0]);
});

test('attributeCampaignResponse never throws — a tracking failure must not block a real request', async () => {
  const client = { from() { throw new Error('boom'); } };
  const result = await attributeCampaignResponse(client, 'e1', 'name_change');
  assert.equal(result, null);
});

// ─── Regression: campaign_send now claims atomically before sending ─────────
//
// Every other batch Telegram send in this codebase (daily orders, violation
// notices, salary slips) claims a row FIRST, so a second concurrent call sees
// the claim and skips — see telegram_notification_logs' and
// telegram_salary_slip_deliveries' claim/settle pattern. campaign_send used to
// read pending recipients and update to sent/failed only after the Telegram
// call, with no intervening claim: two concurrent calls for the SAME campaign
// both read the same pending rows before either had written anything, and both
// sent. sendCampaignToRecipient (telegramCampaigns.js) now claims each
// recipient with an atomic `UPDATE ... WHERE delivery_status = 'pending'`
// before ever calling Telegram — this mock reproduces the real race with two
// genuinely concurrent calls sharing one mutable row set, not just two
// sequential mocks that never see each other's writes.
function mutatingTable(rows) {
  const state = { rows: rows.map((row) => ({ ...row })) };
  const newBuilder = () => {
    const filters = {};
    const builder = {
      select() { return builder; },
      eq(col, val) { filters[col] = val; return builder; },
      in(col, vals) { filters[`${col}__in`] = vals; return builder; },
      not() { return builder; },
      order() { return builder; },
      limit() { return builder; },
      range() { return builder; },
      update(payload) {
        const updateFilters = {};
        const applyUpdate = () => {
          const matches = state.rows.filter((row) => matchesFilters(row, updateFilters));
          matches.forEach((row) => Object.assign(row, payload));
          return matches;
        };
        const updateBuilder = {
          eq(col, val) { updateFilters[col] = val; return updateBuilder; },
          select() {
            return {
              async maybeSingle() {
                await new Promise((resolve) => setTimeout(resolve, 0));
                // The delay lands here, before the matching row-set is even read —
                // so a claim that loses the race sees the OTHER call's already-
                // committed 'sending' status, exactly like a real UPDATE ... WHERE
                // waiting on the row lock and re-evaluating its WHERE clause after.
                const [match] = applyUpdate();
                return { data: match ? { id: match.id } : null, error: null };
              },
            };
          },
          then(resolve) {
            (async () => {
              await new Promise((r) => setTimeout(r, 0));
              applyUpdate();
              resolve({ error: null });
            })();
          },
        };
        return updateBuilder;
      },
      async maybeSingle() {
        await new Promise((resolve) => setTimeout(resolve, 0));
        const match = state.rows.find((row) => matchesFilters(row, filters));
        return { data: match ?? null, error: null };
      },
      then(resolve) {
        (async () => {
          await new Promise((r) => setTimeout(r, 0));
          resolve({ data: state.rows.filter((row) => matchesFilters(row, filters)), error: null });
        })();
      },
    };
    return builder;
  };
  return { builder: newBuilder, state };
}

test('campaign_send: two concurrent calls for the same campaign send exactly once to one pending recipient', async () => {
  const campaigns = mutatingTable([{ id: 'camp-race', status: 'draft', requested_fields: ['name'], requested_documents: [], started_at: null }]);
  const recipients = mutatingTable([{ id: 'r1', employee_id: 'e1', campaign_id: 'camp-race', delivery_status: 'pending' }]);
  const employees = mutatingTable([{
    id: 'e1', name: 'Rider One', telegram_chat_id: '111', status: 'active',
    sponsorship_status: 'not_sponsored', telegram_notifications_enabled: true, preferred_language: 'ar',
  }]);
  const auditLog = makeTable([]);
  const client = {
    from(table) {
      if (table === 'telegram_data_campaigns') return campaigns.builder();
      if (table === 'telegram_campaign_recipients') return recipients.builder();
      if (table === 'employees') return employees.builder();
      if (table === 'admin_action_log') return auditLog.builder();
      throw new Error(`Unexpected table: ${table}`);
    },
  };

  let telegramSendCount = 0;
  const originalFetch = global.fetch;
  global.fetch = async () => {
    telegramSendCount += 1;
    return { ok: true, json: async () => ({ ok: true, result: { message_id: 1 } }) };
  };
  try {
    const [resultA, resultB] = await Promise.all([
      executeTelegramCampaignAction(client, { bot_token: 'T', enabled: true }, { action: 'campaign_send', campaign_id: 'camp-race' }, {}),
      executeTelegramCampaignAction(client, { bot_token: 'T', enabled: true }, { action: 'campaign_send', campaign_id: 'camp-race' }, {}),
    ]);
    assert.equal(telegramSendCount, 1, 'exactly one Telegram send must occur for one pending recipient, not two');
    assert.equal(resultA.sent + resultB.sent, 1, 'exactly one of the two calls actually sent');
    assert.equal(recipients.state.rows[0].delivery_status, 'sent', 'the recipient settles to sent, not stuck claimed');
  } finally {
    global.fetch = originalFetch;
  }
});

test('campaign_send: concurrency protection does not suppress legitimate different recipients', async () => {
  const campaigns = mutatingTable([{ id: 'camp-multi', status: 'draft', requested_fields: ['name'], requested_documents: [], started_at: null }]);
  const recipients = mutatingTable([
    { id: 'r1', employee_id: 'e1', campaign_id: 'camp-multi', delivery_status: 'pending' },
    { id: 'r2', employee_id: 'e2', campaign_id: 'camp-multi', delivery_status: 'pending' },
    { id: 'r3', employee_id: 'e3', campaign_id: 'camp-multi', delivery_status: 'pending' },
  ]);
  const employees = mutatingTable([
    { id: 'e1', name: 'Rider One', telegram_chat_id: '111', status: 'active', sponsorship_status: 'not_sponsored', telegram_notifications_enabled: true, preferred_language: 'ar' },
    { id: 'e2', name: 'Rider Two', telegram_chat_id: '222', status: 'active', sponsorship_status: 'not_sponsored', telegram_notifications_enabled: true, preferred_language: 'ar' },
    { id: 'e3', name: 'Rider Three', telegram_chat_id: '333', status: 'active', sponsorship_status: 'not_sponsored', telegram_notifications_enabled: true, preferred_language: 'ar' },
  ]);
  const auditLog = makeTable([]);
  const client = {
    from(table) {
      if (table === 'telegram_data_campaigns') return campaigns.builder();
      if (table === 'telegram_campaign_recipients') return recipients.builder();
      if (table === 'employees') return employees.builder();
      if (table === 'admin_action_log') return auditLog.builder();
      throw new Error(`Unexpected table: ${table}`);
    },
  };

  let telegramSendCount = 0;
  const originalFetch = global.fetch;
  global.fetch = async () => {
    telegramSendCount += 1;
    return { ok: true, json: async () => ({ ok: true, result: { message_id: 1 } }) };
  };
  try {
    const [resultA, resultB] = await Promise.all([
      executeTelegramCampaignAction(client, { bot_token: 'T', enabled: true }, { action: 'campaign_send', campaign_id: 'camp-multi' }, {}),
      executeTelegramCampaignAction(client, { bot_token: 'T', enabled: true }, { action: 'campaign_send', campaign_id: 'camp-multi' }, {}),
    ]);
    assert.equal(telegramSendCount, 3, 'all three distinct recipients must still be sent to exactly once each');
    assert.equal(resultA.sent + resultB.sent, 3, 'the three sends are split across the two concurrent calls, not lost');
    assert.ok(recipients.state.rows.every((row) => row.delivery_status === 'sent'), 'every recipient settles to sent');
  } finally {
    global.fetch = originalFetch;
  }
});

test('campaign_send: a failed send settles to failed, not stuck claimed', async () => {
  const campaigns = mutatingTable([{ id: 'camp-fail', status: 'draft', requested_fields: ['name'], requested_documents: [], started_at: null }]);
  const recipients = mutatingTable([{ id: 'r1', employee_id: 'e1', campaign_id: 'camp-fail', delivery_status: 'pending' }]);
  const employees = mutatingTable([{
    id: 'e1', name: 'Rider One', telegram_chat_id: '111', status: 'active',
    sponsorship_status: 'not_sponsored', telegram_notifications_enabled: true, preferred_language: 'ar',
  }]);
  const auditLog = makeTable([]);
  const client = {
    from(table) {
      if (table === 'telegram_data_campaigns') return campaigns.builder();
      if (table === 'telegram_campaign_recipients') return recipients.builder();
      if (table === 'employees') return employees.builder();
      if (table === 'admin_action_log') return auditLog.builder();
      throw new Error(`Unexpected table: ${table}`);
    },
  };

  const originalFetch = global.fetch;
  global.fetch = async () => ({ ok: false, json: async () => ({ ok: false, description: 'boom' }) });
  try {
    const result = await executeTelegramCampaignAction(
      client, { bot_token: 'T', enabled: true }, { action: 'campaign_send', campaign_id: 'camp-fail' }, {},
    );
    assert.equal(result.failed, 1);
    assert.equal(recipients.state.rows[0].delivery_status, 'failed', 'a failed send settles to failed, never left claimed');
  } finally {
    global.fetch = originalFetch;
  }
});

test('campaign_send: ambiguous transport loss remains claimed and cannot be sent automatically again', async () => {
  const campaigns = mutatingTable([{ id: 'camp-ambiguous', status: 'draft', requested_fields: ['name'], requested_documents: [], started_at: null }]);
  const recipients = mutatingTable([{ id: 'r1', employee_id: 'e1', campaign_id: 'camp-ambiguous', delivery_status: 'pending' }]);
  const employees = mutatingTable([{
    id: 'e1', name: 'Rider One', telegram_chat_id: '111', status: 'active',
    sponsorship_status: 'not_sponsored', telegram_notifications_enabled: true, preferred_language: 'ar',
  }]);
  const client = createAdminClient({
    telegram_data_campaigns: campaigns,
    telegram_campaign_recipients: recipients,
    employees,
  });

  const originalFetch = global.fetch;
  let telegramCalls = 0;
  global.fetch = async () => {
    telegramCalls += 1;
    throw new TypeError('connection lost after dispatch');
  };
  try {
    const first = await executeTelegramCampaignAction(
      client, { bot_token: 'T', enabled: true }, { action: 'campaign_send', campaign_id: 'camp-ambiguous' }, {},
    );
    assert.equal(first.failed, 1);
    assert.equal(recipients.state.rows[0].delivery_status, 'sending');
    assert.equal(recipients.state.rows[0].error_message, 'delivery_state_unknown');

    await assert.rejects(
      () => executeTelegramCampaignAction(
        client, { bot_token: 'T', enabled: true }, { action: 'campaign_send', campaign_id: 'camp-ambiguous' }, {},
      ),
      (error) => error.status === 409,
    );
    assert.equal(telegramCalls, 1);
  } finally {
    global.fetch = originalFetch;
  }
});

function campaignFixture(id) {
  const campaigns = mutatingTable([{ id, status: 'draft', requested_fields: ['name'], requested_documents: [], started_at: null }]);
  const recipients = mutatingTable([{ id: 'r1', employee_id: 'e1', campaign_id: id, delivery_status: 'pending' }]);
  const employees = mutatingTable([{
    id: 'e1', name: 'Rider One', telegram_chat_id: '111', status: 'active',
    sponsorship_status: 'not_sponsored', telegram_notifications_enabled: true, preferred_language: 'ar',
  }]);
  const client = createAdminClient({
    telegram_data_campaigns: campaigns,
    telegram_campaign_recipients: recipients,
    employees,
  });
  return { client, recipients };
}

test('campaign_send: a 5xx ok:false reply is ambiguous, stays claimed and is never sent again', async () => {
  const { client, recipients } = campaignFixture('camp-5xx');
  const originalFetch = global.fetch;
  let telegramCalls = 0;
  global.fetch = async () => {
    telegramCalls += 1;
    return { ok: false, status: 502, json: async () => ({ ok: false, description: 'Bad Gateway' }) };
  };
  try {
    const first = await executeTelegramCampaignAction(
      client, { bot_token: 'T', enabled: true }, { action: 'campaign_send', campaign_id: 'camp-5xx' }, {},
    );
    assert.equal(first.failed, 1);
    assert.equal(recipients.state.rows[0].delivery_status, 'sending');
    assert.equal(recipients.state.rows[0].error_message, 'delivery_state_unknown');
    assert.equal(telegramCalls, 1, 'no plain-text fallback after a 5xx on the formatted attempt');

    await assert.rejects(
      () => executeTelegramCampaignAction(
        client, { bot_token: 'T', enabled: true }, { action: 'campaign_send', campaign_id: 'camp-5xx' }, {},
      ),
      (error) => error.status === 409,
    );
    assert.equal(telegramCalls, 1);
  } finally {
    global.fetch = originalFetch;
  }
});

test('campaign_send: a 429 reply stays a confirmed failure', async () => {
  const { client, recipients } = campaignFixture('camp-429');
  const originalFetch = global.fetch;
  global.fetch = async () => ({ ok: false, status: 429, json: async () => ({ ok: false, description: 'Too Many Requests' }) });
  try {
    await executeTelegramCampaignAction(
      client, { bot_token: 'T', enabled: true }, { action: 'campaign_send', campaign_id: 'camp-429' }, {},
    );
    assert.equal(recipients.state.rows[0].delivery_status, 'failed');
  } finally {
    global.fetch = originalFetch;
  }
});

function createFailingRecipientsClient({ deleteError = null } = {}) {
  const log = { deleted: [], deleteExecuted: false };
  const thenable = (result, onRun) => ({
    then(resolve, reject) {
      onRun?.();
      return Promise.resolve(result).then(resolve, reject);
    },
  });
  const client = {
    from(table) {
      if (table === 'admin_action_log') {
        return { insert: () => Promise.resolve({ data: null, error: null }) };
      }
      if (table === 'telegram_data_campaigns') {
        return {
          insert: () => ({ select: () => ({ single: () => Promise.resolve({ data: { id: 'camp-new' }, error: null }) }) }),
          delete: () => ({
            eq: (_column, value) => thenable({ error: deleteError }, () => {
              log.deleteExecuted = true;
              log.deleted.push(value);
            }),
          }),
        };
      }
      if (table === 'telegram_campaign_recipients') {
        return { insert: () => Promise.resolve({ data: null, error: { message: 'recipients insert failed' } }) };
      }
      if (table === 'employees') {
        const query = {
          select: () => query,
          order: () => query,
          range: () => query,
          in: () => query,
          not: () => query,
          then: (resolve) => resolve({
            data: [{ id: 'e1', telegram_chat_id: '111', status: 'active', sponsorship_status: 'not_sponsored', telegram_notifications_enabled: true }],
            error: null,
          }),
        };
        return query;
      }
      throw new Error(`Unexpected table: ${table}`);
    },
  };
  return { client, log };
}

test('campaign_create actually deletes the new campaign when recipients cannot be inserted', async () => {
  const { client, log } = createFailingRecipientsClient();

  await assert.rejects(
    () => executeTelegramCampaignAction(client, {}, {
      action: 'campaign_create', title: 'Orphan check', requested_fields: ['name'], target_mode: 'all',
    }, { actorUserId: 'admin-1' }),
    /recipients insert failed/,
  );

  assert.equal(log.deleteExecuted, true, 'the delete query must be awaited, not just built');
  assert.deepEqual(log.deleted, ['camp-new']);
});

test('campaign_create reports the original error and logs when the cleanup delete also fails', async (t) => {
  const logged = [];
  t.mock.method(console, 'error', (line) => { logged.push(String(line)); });
  const { client } = createFailingRecipientsClient({ deleteError: { message: 'delete failed' } });

  await assert.rejects(
    () => executeTelegramCampaignAction(client, {}, {
      action: 'campaign_create', title: 'Orphan check', requested_fields: ['name'], target_mode: 'all',
    }, { actorUserId: 'admin-1' }),
    /recipients insert failed/,
  );

  assert.ok(logged.some((line) => line.includes('Campaign orphan cleanup failed') && line.includes('delete failed')));
});
