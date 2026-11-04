import test from 'node:test';
import assert from 'node:assert/strict';

import { executeTelegramSalarySlipAction } from './telegramSalarySlips.js';

/**
 * Private salary-slip delivery: the server never trusts a client's "this is a
 * valid PDF" claim, never accepts a client-supplied chat id (the recipient is
 * always resolved from employee_id), and every send is idempotent unless the
 * caller deliberately passes force.
 */

const VALID_PDF = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.from('fake pdf body')]);
const NOT_A_PDF = Buffer.from('this is definitely not a pdf');

function makeTable(rows) {
  const state = { rows: [...rows], inserted: [] };
  const newBuilder = () => {
    const filters = {};
    const builder = {
      select() { return builder; },
      eq(column, value) { filters[column] = value; return builder; },
      in(column, values) { filters[`${column}__in`] = values; return builder; },
      not() { return builder; },
      order() { return builder; },
      limit() { return builder; },
      range() { return builder; },
      insert(payload) {
        const violatesUnique = state.rows.some((row) => (
          row.employee_id === payload.employee_id
          && row.month_year === payload.month_year
          && ['pending', 'sent'].includes(row.status)
        ));
        if (violatesUnique) {
          return { select: () => ({ single: async () => ({ data: null, error: { code: '23505', message: 'duplicate' } }) }) };
        }
        const row = { id: `delivery-${state.rows.length + 1}`, ...payload };
        state.rows.push(row);
        state.inserted.push(row);
        return { select: () => ({ single: async () => ({ data: { id: row.id }, error: null }) }) };
      },
      update(payload) {
        const updateFilters = {};
        const apply = () => {
          state.rows
            .filter((row) => Object.entries(updateFilters).every(([key, value]) => (
              key.endsWith('__in') ? value.includes(row[key.replace('__in', '')]) : row[key] === value
            )))
            .forEach((row) => Object.assign(row, payload));
        };
        const updateBuilder = {
          eq(column, value) { updateFilters[column] = value; return updateBuilder; },
          in(column, values) {
            updateFilters[`${column}__in`] = values;
            apply();
            return Promise.resolve({ error: null });
          },
          then(resolve) { apply(); return resolve({ error: null }); },
        };
        return updateBuilder;
      },
      async maybeSingle() {
        const match = state.rows.find((row) => Object.entries(filters)
          .every(([key, value]) => (key.endsWith('__in') ? true : row[key] === value)));
        return { data: match ?? null, error: null };
      },
      then(resolve) {
        const matched = state.rows.filter((row) => Object.entries(filters).every(([key, value]) => {
          if (key.endsWith('__in')) return value.includes(row[key.replace('__in', '')]);
          return row[key] === value;
        }));
        return resolve({ data: matched, error: null });
      },
    };
    return builder;
  };
  return { builder: newBuilder, state };
}

function createAdminClient({ employees, salaryRecords, deliveries, storageFiles = {}, auditLog = makeTable([]) }) {
  const tables = {
    employees: makeTable(employees),
    salary_records: makeTable(salaryRecords),
    telegram_salary_slip_deliveries: deliveries,
    admin_action_log: auditLog,
  };
  return {
    from(table) {
      if (!tables[table]) throw new Error(`Unexpected table: ${table}`);
      return tables[table].builder();
    },
    async rpc(name, args) {
      if (name !== 'claim_telegram_salary_slip_delivery') throw new Error(`Unexpected RPC: ${name}`);
      if (args.p_resend) {
        deliveries.state.rows
          .filter((row) => row.employee_id === args.p_employee_id && row.month_year === args.p_month_year && row.status === 'sent')
          .forEach((row) => { row.status = 'superseded'; });
      }
      const violatesUnique = deliveries.state.rows.some((row) => (
        row.employee_id === args.p_employee_id
        && row.month_year === args.p_month_year
        && ['pending', 'sent'].includes(row.status)
      ));
      if (violatesUnique) return { data: null, error: { code: '23505', message: 'duplicate' } };
      const row = {
        id: `delivery-${deliveries.state.rows.length + 1}`,
        employee_id: args.p_employee_id,
        month_year: args.p_month_year,
        storage_path: args.p_storage_path,
        status: 'pending',
        sent_by: args.p_sent_by,
      };
      deliveries.state.rows.push(row);
      deliveries.state.inserted.push(row);
      return { data: row.id, error: null };
    },
    storage: {
      from(bucket) {
        return {
          upload: async (path, buffer) => {
            storageFiles[`${bucket}/${path}`] = buffer;
            return { data: { path }, error: null };
          },
          download: async (path) => {
            const buffer = storageFiles[`${bucket}/${path}`];
            if (!buffer) return { data: null, error: { message: 'not found' } };
            return { data: { arrayBuffer: async () => buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) }, error: null };
          },
          list: async (prefix, { search } = {}) => {
            const exists = Object.keys(storageFiles).some((key) => key === `${bucket}/${prefix}/${search}`);
            return { data: exists ? [{ name: search }] : [], error: null };
          },
        };
      },
    },
  };
}

test('salary_slip_upload rejects a file that is not actually a PDF', async () => {
  const client = createAdminClient({
    employees: [], salaryRecords: [{ id: 'sr-1', employee_id: 'e1', month_year: '2026-07' }], deliveries: makeTable([]),
  });
  await assert.rejects(
    () => executeTelegramSalarySlipAction(client, {}, {
      action: 'salary_slip_upload', employee_id: 'e1', month_year: '2026-07', pdf_base64: NOT_A_PDF.toString('base64'),
    }, {}),
    (error) => error.status === 400 && /not a valid PDF/iu.test(error.message),
  );
});

test('salary_slip_upload rejects when no salary record exists for that employee+month', async () => {
  const client = createAdminClient({ employees: [], salaryRecords: [], deliveries: makeTable([]) });
  await assert.rejects(
    () => executeTelegramSalarySlipAction(client, {}, {
      action: 'salary_slip_upload', employee_id: 'e1', month_year: '2026-07', pdf_base64: VALID_PDF.toString('base64'),
    }, {}),
    (error) => error.status === 404,
  );
});

test('salary_slip_upload accepts and stores a valid small PDF', async () => {
  const storageFiles = {};
  const client = createAdminClient({
    employees: [], salaryRecords: [{ id: 'sr-1', employee_id: 'e1', month_year: '2026-07' }], deliveries: makeTable([]), storageFiles,
  });
  const result = await executeTelegramSalarySlipAction(client, {}, {
    action: 'salary_slip_upload', employee_id: 'e1', month_year: '2026-07', pdf_base64: VALID_PDF.toString('base64'),
  }, {});
  assert.deepEqual(result, { employee_id: 'e1', month_year: '2026-07', uploaded: true });
  assert.ok(storageFiles['payroll-slips/e1/2026-07.pdf']);
});

test('salary_slip_send_preview reports not_linked, slip_unavailable, already_sent and ready distinctly', async () => {
  const storageFiles = { 'payroll-slips/e1/2026-07.pdf': VALID_PDF };
  const client = createAdminClient({
    employees: [
      { id: 'e1', name: 'Ready Rider', telegram_chat_id: '111', status: 'active', sponsorship_status: 'not_sponsored', telegram_notifications_enabled: true },
      { id: 'e2', name: 'Unlinked Rider', telegram_chat_id: null, status: 'active', sponsorship_status: 'not_sponsored', telegram_notifications_enabled: true },
      { id: 'e3', name: 'No Slip Rider', telegram_chat_id: '333', status: 'active', sponsorship_status: 'not_sponsored', telegram_notifications_enabled: true },
    ],
    salaryRecords: [
      { employee_id: 'e1', month_year: '2026-07' },
      { employee_id: 'e2', month_year: '2026-07' },
      { employee_id: 'e3', month_year: '2026-07' },
    ],
    deliveries: makeTable([]),
    storageFiles,
  });

  const result = await executeTelegramSalarySlipAction(client, {}, {
    action: 'salary_slip_send_preview', month_year: '2026-07', employee_ids: ['e1', 'e2', 'e3'],
  }, {});

  const byId = Object.fromEntries(result.rows.map((row) => [row.employee_id, row.status]));
  assert.equal(byId.e1, 'ready');
  assert.equal(byId.e2, 'not_linked');
  assert.equal(byId.e3, 'slip_unavailable');
});

test('salary_slip_send_preview marks terminated and absconded riders not_eligible', async () => {
  const mk = (id, sponsorship) => ({ id, name: id, telegram_chat_id: '111', status: 'active', sponsorship_status: sponsorship, telegram_notifications_enabled: true });
  const client = createAdminClient({
    employees: [mk('e1', 'not_sponsored'), mk('e2', 'terminated'), mk('e3', 'absconded')],
    salaryRecords: ['e1', 'e2', 'e3'].map((id) => ({ employee_id: id, month_year: '2026-07' })),
    deliveries: makeTable([]),
    storageFiles: {},
  });
  const result = await executeTelegramSalarySlipAction(client, {}, {
    action: 'salary_slip_send_preview', month_year: '2026-07', employee_ids: ['e1', 'e2', 'e3'],
  }, {});
  const byId = Object.fromEntries(result.rows.map((row) => [row.employee_id, row.status]));
  assert.equal(byId.e2, 'not_eligible');
  assert.equal(byId.e3, 'not_eligible');
  assert.notEqual(byId.e1, 'not_eligible');
});

test('salary_slip_send_preview returns every Payroll bulk-review count, including previous failures', async () => {
  const storageFiles = {
    'payroll-slips/e1/2026-07.pdf': VALID_PDF,
    'payroll-slips/e2/2026-07.pdf': VALID_PDF,
    'payroll-slips/e4/2026-07.pdf': VALID_PDF,
  };
  const client = createAdminClient({
    employees: [
      { id: 'e1', name: 'Ready', telegram_chat_id: '111', status: 'active', sponsorship_status: 'not_sponsored', telegram_notifications_enabled: true },
      { id: 'e2', name: 'Failed before', telegram_chat_id: '222', status: 'active', sponsorship_status: 'not_sponsored', telegram_notifications_enabled: true },
      { id: 'e3', name: 'Missing link', telegram_chat_id: null, status: 'active', sponsorship_status: 'not_sponsored', telegram_notifications_enabled: true },
      { id: 'e4', name: 'Already sent', telegram_chat_id: '444', status: 'active', sponsorship_status: 'not_sponsored', telegram_notifications_enabled: true },
      { id: 'e5', name: 'PDF missing', telegram_chat_id: '555', status: 'active', sponsorship_status: 'not_sponsored', telegram_notifications_enabled: true },
    ],
    salaryRecords: ['e1', 'e2', 'e3', 'e4', 'e5'].map((employee_id) => ({ employee_id, month_year: '2026-07' })),
    deliveries: makeTable([
      { id: 'failed-1', employee_id: 'e2', month_year: '2026-07', status: 'failed', created_at: '2026-07-02T00:00:00Z' },
      { id: 'sent-1', employee_id: 'e4', month_year: '2026-07', status: 'sent', created_at: '2026-07-03T00:00:00Z' },
    ]),
    storageFiles,
  });

  const result = await executeTelegramSalarySlipAction(client, {}, {
    action: 'salary_slip_send_preview', month_year: '2026-07',
  }, {});

  assert.deepEqual({
    eligible_riders: result.eligible_riders,
    linked_riders: result.linked_riders,
    missing_telegram_link: result.missing_telegram_link,
    pdf_ready: result.pdf_ready,
    pdf_missing: result.pdf_missing,
    already_sent: result.already_sent,
    failed_previously: result.failed_previously,
    will_send_now: result.will_send_now,
  }, {
    eligible_riders: 5,
    linked_riders: 4,
    missing_telegram_link: 1,
    pdf_ready: 3,
    pdf_missing: 2,
    already_sent: 1,
    failed_previously: 1,
    will_send_now: 2,
  });
  assert.equal(result.rows.find((row) => row.employee_id === 'e2').failed_previously, true);
});

test('salary_slip_payroll_status maps pending deliveries to sending without changing the other Payroll states', async () => {
  const client = createAdminClient({
    employees: [
      { id: 'e1', name: 'Unlinked', telegram_chat_id: null, status: 'active', sponsorship_status: 'not_sponsored', telegram_notifications_enabled: true },
      { id: 'e2', name: 'Not sent', telegram_chat_id: '222', status: 'active', sponsorship_status: 'not_sponsored', telegram_notifications_enabled: true },
      { id: 'e3', name: 'Sent', telegram_chat_id: '333', status: 'active', sponsorship_status: 'not_sponsored', telegram_notifications_enabled: true },
      { id: 'e4', name: 'Failed', telegram_chat_id: '444', status: 'active', sponsorship_status: 'not_sponsored', telegram_notifications_enabled: true },
      { id: 'e5', name: 'Sending', telegram_chat_id: '555', status: 'active', sponsorship_status: 'not_sponsored', telegram_notifications_enabled: true },
    ],
    salaryRecords: ['e1', 'e2', 'e3', 'e4', 'e5'].map((employee_id) => ({ employee_id, month_year: '2026-07' })),
    deliveries: makeTable([
      { id: 'sent-1', employee_id: 'e3', month_year: '2026-07', status: 'sent', created_at: '2026-07-02T00:00:00Z' },
      { id: 'failed-1', employee_id: 'e4', month_year: '2026-07', status: 'failed', created_at: '2026-07-03T00:00:00Z' },
      { id: 'pending-1', employee_id: 'e5', month_year: '2026-07', status: 'pending', created_at: '2026-07-04T00:00:00Z' },
    ]),
  });

  const result = await executeTelegramSalarySlipAction(client, {}, {
    action: 'salary_slip_payroll_status', month_year: '2026-07',
  }, {});
  assert.deepEqual(Object.fromEntries(result.rows.map((row) => [row.employee_id, row.delivery_status])), {
    e1: 'not_linked', e2: 'not_sent', e3: 'sent', e4: 'failed', e5: 'sending',
  });
});

test('salary_slip_send_batch sends only to private rider chats, resolving chat id from employee_id — never client-supplied', async () => {
  const storageFiles = {
    'payroll-slips/e1/2026-07.pdf': VALID_PDF,
    'payroll-slips/e2/2026-07.pdf': VALID_PDF,
  };
  const deliveries = makeTable([]);
  const client = createAdminClient({
    employees: [
      { id: 'e1', name: 'Ready Rider', telegram_chat_id: '111', status: 'active', sponsorship_status: 'not_sponsored', telegram_notifications_enabled: true, preferred_language: 'ar' },
      { id: 'e2', name: 'Group target is forbidden', telegram_chat_id: '-100222', status: 'active', sponsorship_status: 'not_sponsored', telegram_notifications_enabled: true, preferred_language: 'ar' },
    ],
    salaryRecords: [
      { employee_id: 'e1', month_year: '2026-07' },
      { employee_id: 'e2', month_year: '2026-07' },
    ],
    deliveries,
    storageFiles,
  });

  const fetchCalls = [];
  const originalFetch = global.fetch;
  const originalSetTimeout = global.setTimeout;
  let documentDeadline;
  global.setTimeout = (callback, timeout, ...args) => {
    if (timeout === 30_000) documentDeadline = timeout;
    return originalSetTimeout(callback, timeout, ...args);
  };
  global.fetch = async (url, opts) => {
    fetchCalls.push({ url, opts });
    return { ok: true, json: async () => ({ ok: true, result: { message_id: 42 } }) };
  };
  try {
    const result = await executeTelegramSalarySlipAction(
      client, { bot_token: 'TEST_TOKEN', enabled: true },
      { action: 'salary_slip_send_batch', month_year: '2026-07', employee_ids: ['e1', 'e2'] },
      { actorUserId: 'admin-1' },
    );
    assert.equal(result.sent, 1);
    assert.equal(result.skipped, 1);
    assert.equal(result.results.find((row) => row.employee_id === 'e2').reason, 'not_linked');
    assert.equal(fetchCalls.length, 1);
    assert.match(fetchCalls[0].url, /sendDocument$/u);
    assert.equal(documentDeadline, 30_000, 'salary document uploads use the longer Telegram deadline');
    // The FormData carries chat_id resolved from the employee row — the request
    // never named a chat id at all, so there is nothing for a caller to forge.
    assert.equal(fetchCalls[0].opts.body.get('chat_id'), '111');
    assert.equal(deliveries.state.rows[0].status, 'sent');
    assert.equal(deliveries.state.rows[0].sent_by, 'admin-1');
  } finally {
    global.fetch = originalFetch;
    global.setTimeout = originalSetTimeout;
  }
});

test('a second bulk send is blocked, and the separate resend action supersedes then resends', async () => {
  const storageFiles = { 'payroll-slips/e1/2026-07.pdf': VALID_PDF };
  const deliveries = makeTable([{ employee_id: 'e1', month_year: '2026-07', status: 'sent', storage_path: 'e1/2026-07.pdf' }]);
  const client = createAdminClient({
    employees: [{ id: 'e1', name: 'Rider', telegram_chat_id: '111', status: 'active', sponsorship_status: 'not_sponsored', telegram_notifications_enabled: true }],
    salaryRecords: [{ employee_id: 'e1', month_year: '2026-07' }],
    deliveries,
    storageFiles,
  });

  const originalFetch = global.fetch;
  global.fetch = async () => ({ ok: true, json: async () => ({ ok: true, result: { message_id: 1 } }) });
  try {
    const duplicateBatch = await executeTelegramSalarySlipAction(
      client, { bot_token: 'T', enabled: true },
      { action: 'salary_slip_send_batch', month_year: '2026-07', employee_ids: ['e1'] },
      {},
    );
    assert.equal(duplicateBatch.already_sent, 1);
    assert.equal(duplicateBatch.sent, 0);

    const explicitResend = await executeTelegramSalarySlipAction(
      client, { bot_token: 'T', enabled: true },
      { action: 'salary_slip_resend', month_year: '2026-07', employee_id: 'e1' },
      {},
    );
    assert.equal(explicitResend.sent, 1, 'the dedicated resend action is deliberate and separate');
  } finally {
    global.fetch = originalFetch;
  }
});

test('salary-slip batch and resend invocations write actor-attributed sanitized audits, including a zero-send batch', async () => {
  const auditLog = makeTable([]);
  const deliveries = makeTable([
    { id: 'sent-1', employee_id: 'e-sent', month_year: '2026-07', storage_path: 'e-sent/2026-07.pdf', status: 'sent' },
  ]);
  const client = createAdminClient({
    employees: [
      { id: 'e-unlinked', name: 'Unlinked', telegram_chat_id: null, status: 'active', sponsorship_status: 'not_sponsored', telegram_notifications_enabled: true },
      { id: 'e-sent', name: 'Sent Rider', telegram_chat_id: '222', status: 'active', sponsorship_status: 'not_sponsored', telegram_notifications_enabled: true },
    ],
    salaryRecords: [
      { employee_id: 'e-unlinked', month_year: '2026-07' },
      { employee_id: 'e-sent', month_year: '2026-07' },
    ],
    deliveries,
    auditLog,
    storageFiles: { 'payroll-slips/e-sent/2026-07.pdf': VALID_PDF },
  });

  const zeroSend = await executeTelegramSalarySlipAction(
    client, { bot_token: 'T', enabled: true },
    { action: 'salary_slip_send_batch', month_year: '2026-07', employee_ids: ['e-unlinked'] },
    { actorUserId: 'finance-1' },
  );
  assert.equal(zeroSend.sent, 0);

  const originalFetch = global.fetch;
  global.fetch = async () => ({ ok: true, json: async () => ({ ok: true, result: { message_id: 19 } }) });
  try {
    await executeTelegramSalarySlipAction(
      client, { bot_token: 'T', enabled: true },
      { action: 'salary_slip_resend', month_year: '2026-07', employee_id: 'e-sent' },
      { actorUserId: 'finance-1' },
    );
  } finally {
    global.fetch = originalFetch;
  }

  const [batchAudit, resendAudit] = auditLog.state.inserted;
  assert.equal(batchAudit.user_id, 'finance-1');
  assert.equal(batchAudit.action, 'telegram_salary_slip_batch_completed');
  assert.deepEqual(batchAudit.meta, { period: '2026-07', requested: 1, sent: 0, failed: 0, skipped: 1, already_sent: 0 });
  assert.equal(resendAudit.user_id, 'finance-1');
  assert.equal(resendAudit.action, 'telegram_salary_slip_resend_invoked');
  assert.deepEqual(resendAudit.meta, { period: '2026-07', employee_id: 'e-sent' });
  assert.doesNotMatch(JSON.stringify(auditLog.state.inserted), /salary_amount|net_salary|gross_salary|bot_token|webhook|api\.telegram/iu);
});

test('the separate resend action refuses a merely pending claim', async () => {
  const client = createAdminClient({
    employees: [{ id: 'e1', name: 'Rider', telegram_chat_id: '111', status: 'active', sponsorship_status: 'not_sponsored', telegram_notifications_enabled: true }],
    salaryRecords: [{ employee_id: 'e1', month_year: '2026-07' }],
    deliveries: makeTable([{ employee_id: 'e1', month_year: '2026-07', status: 'pending' }]),
    storageFiles: { 'payroll-slips/e1/2026-07.pdf': VALID_PDF },
  });
  await assert.rejects(
    () => executeTelegramSalarySlipAction(
      client, { bot_token: 'T', enabled: true },
      { action: 'salary_slip_resend', month_year: '2026-07', employee_id: 'e1' }, {},
    ),
    (error) => error.status === 409,
  );
});

test('Telegram acceptance remains duplicate-blocking when final sent settlement fails', async () => {
  const deliveries = makeTable([]);
  const client = createAdminClient({
    employees: [{ id: 'e1', name: 'Rider', telegram_chat_id: '111', status: 'active', sponsorship_status: 'not_sponsored', telegram_notifications_enabled: true }],
    salaryRecords: [{ employee_id: 'e1', month_year: '2026-07' }],
    deliveries,
    storageFiles: { 'payroll-slips/e1/2026-07.pdf': VALID_PDF },
  });
  const originalFrom = client.from.bind(client);
  client.from = (table) => {
    const builder = originalFrom(table);
    if (table !== 'telegram_salary_slip_deliveries') return builder;
    const originalUpdate = builder.update.bind(builder);
    builder.update = (payload) => {
      if (payload.status === 'sent') {
        return { eq: async () => ({ error: { message: 'settlement unavailable' } }) };
      }
      return originalUpdate(payload);
    };
    return builder;
  };

  const originalFetch = global.fetch;
  global.fetch = async () => ({ ok: true, json: async () => ({ ok: true, result: { message_id: 42 } }) });
  try {
    const result = await executeTelegramSalarySlipAction(
      client, { bot_token: 'T', enabled: true },
      { action: 'salary_slip_send_batch', month_year: '2026-07', employee_ids: ['e1'] }, {},
    );
    assert.equal(result.failed, 1);
    assert.equal(result.results[0].error_code, 'delivery_state_unknown');
    assert.equal(deliveries.state.rows[0].status, 'pending', 'the pending claim blocks an unsafe duplicate retry');
  } finally {
    global.fetch = originalFetch;
  }
});

test('a failed-send settlement error is reported as an unknown delivery state instead of being swallowed', async () => {
  const deliveries = makeTable([]);
  const client = createAdminClient({
    employees: [{ id: 'e1', name: 'Rider', telegram_chat_id: '111', status: 'active', sponsorship_status: 'not_sponsored', telegram_notifications_enabled: true }],
    salaryRecords: [{ employee_id: 'e1', month_year: '2026-07' }],
    deliveries,
    storageFiles: { 'payroll-slips/e1/2026-07.pdf': VALID_PDF },
  });
  const originalFrom = client.from.bind(client);
  client.from = (table) => {
    const builder = originalFrom(table);
    if (table !== 'telegram_salary_slip_deliveries') return builder;
    const originalUpdate = builder.update.bind(builder);
    builder.update = (payload) => payload.status === 'failed'
      ? { eq: async () => ({ error: { message: 'failed settlement unavailable' } }) }
      : originalUpdate(payload);
    return builder;
  };

  const originalFetch = global.fetch;
  global.fetch = async () => { throw new TypeError('Telegram unavailable'); };
  try {
    const result = await executeTelegramSalarySlipAction(
      client, { bot_token: 'T', enabled: true },
      { action: 'salary_slip_send_batch', month_year: '2026-07', employee_ids: ['e1'] }, {},
    );
    assert.equal(result.failed, 1);
    assert.equal(result.results[0].error_code, 'delivery_state_unknown');
    assert.equal(deliveries.state.rows[0].status, 'pending');
  } finally {
    global.fetch = originalFetch;
  }
});

test('an ambiguous salary-document transport failure preserves the claim and blocks every automatic resend', async () => {
  const deliveries = makeTable([]);
  const client = createAdminClient({
    employees: [{ id: 'e1', name: 'Rider', telegram_chat_id: '111', status: 'active', sponsorship_status: 'not_sponsored', telegram_notifications_enabled: true }],
    salaryRecords: [{ employee_id: 'e1', month_year: '2026-07' }],
    deliveries,
    storageFiles: { 'payroll-slips/e1/2026-07.pdf': VALID_PDF },
  });
  const originalFetch = global.fetch;
  let telegramCalls = 0;
  global.fetch = async () => {
    telegramCalls += 1;
    throw new TypeError('connection lost after dispatch');
  };
  try {
    const first = await executeTelegramSalarySlipAction(
      client, { bot_token: 'T', enabled: true },
      { action: 'salary_slip_send_batch', month_year: '2026-07', employee_ids: ['e1'] }, {},
    );
    assert.equal(first.results[0].error_code, 'delivery_state_unknown');
    assert.equal(deliveries.state.rows[0].status, 'pending');
    assert.equal(deliveries.state.rows[0].error_code, 'delivery_state_unknown');

    const second = await executeTelegramSalarySlipAction(
      client, { bot_token: 'T', enabled: true },
      { action: 'salary_slip_send_batch', month_year: '2026-07', employee_ids: ['e1'] }, {},
    );
    assert.equal(second.already_sent, 1);
    assert.equal(telegramCalls, 1, 'the unique pending claim must prevent a duplicate document upload');

    await assert.rejects(
      () => executeTelegramSalarySlipAction(
        client, { bot_token: 'T', enabled: true },
        { action: 'salary_slip_resend', month_year: '2026-07', employee_id: 'e1' }, {},
      ),
      (error) => error.status === 409,
    );
  } finally {
    global.fetch = originalFetch;
  }
});

test('a partial batch failure is isolated and never mutates salary records or the canonical PDFs', async () => {
  const storageFiles = {
    'payroll-slips/e1/2026-07.pdf': VALID_PDF,
    'payroll-slips/e2/2026-07.pdf': VALID_PDF,
  };
  const salaryRecords = [
    { id: 'sr-1', employee_id: 'e1', month_year: '2026-07', status: 'approved', net_salary: 1000 },
    { id: 'sr-2', employee_id: 'e2', month_year: '2026-07', status: 'approved', net_salary: 2000 },
    { id: 'sr-3', employee_id: 'e3', month_year: '2026-07', status: 'approved', net_salary: 3000 },
  ];
  const originalSalaryRecords = structuredClone(salaryRecords);
  const originalFiles = Object.fromEntries(Object.entries(storageFiles).map(([key, value]) => [key, Buffer.from(value)]));
  const deliveries = makeTable([]);
  const client = createAdminClient({
    employees: [
      { id: 'e1', name: 'Success', telegram_chat_id: '111', status: 'active', sponsorship_status: 'not_sponsored', telegram_notifications_enabled: true },
      { id: 'e2', name: 'Telegram rejects', telegram_chat_id: '222', status: 'active', sponsorship_status: 'not_sponsored', telegram_notifications_enabled: true },
      { id: 'e3', name: 'No link', telegram_chat_id: null, status: 'active', sponsorship_status: 'not_sponsored', telegram_notifications_enabled: true },
    ],
    salaryRecords,
    deliveries,
    storageFiles,
  });

  const originalFetch = global.fetch;
  global.fetch = async (_url, options) => {
    const chatId = options.body.get('chat_id');
    return chatId === '111'
      ? { ok: true, json: async () => ({ ok: true, result: { message_id: 11 } }) }
      : { ok: false, json: async () => ({ ok: false, description: 'rejected' }) };
  };
  try {
    const result = await executeTelegramSalarySlipAction(
      client, { bot_token: 'T', enabled: true },
      { action: 'salary_slip_send_batch', month_year: '2026-07', employee_ids: ['e1', 'e2', 'e3'] },
      { actorUserId: 'finance-1' },
    );
    assert.deepEqual({ sent: result.sent, failed: result.failed, skipped: result.skipped }, { sent: 1, failed: 1, skipped: 1 });
    assert.equal(result.results.find((row) => row.employee_id === 'e3').reason, 'not_linked');
    assert.deepEqual(salaryRecords, originalSalaryRecords, 'salary calculation/approval records remain byte-for-byte unchanged');
    for (const [path, bytes] of Object.entries(originalFiles)) {
      assert.deepEqual(storageFiles[path], bytes, `canonical PDF ${path} remains unchanged`);
    }
    assert.deepEqual(deliveries.state.rows.map((row) => row.status).sort(), ['failed', 'sent']);
  } finally {
    global.fetch = originalFetch;
  }
});

test('salary_slip_delivery_log filters by employee and month', async () => {
  const deliveries = makeTable([
    { id: 'd1', employee_id: 'e1', month_year: '2026-07', status: 'sent' },
    { id: 'd2', employee_id: 'e2', month_year: '2026-07', status: 'sent' },
  ]);
  const client = createAdminClient({ employees: [], salaryRecords: [], deliveries });
  const result = await executeTelegramSalarySlipAction(client, {}, {
    action: 'salary_slip_delivery_log', employee_id: 'e1',
  }, {});
  assert.equal(result.length, 1);
  assert.equal(result[0].employee_id, 'e1');
});

function slipFixture() {
  const deliveries = makeTable([]);
  const client = createAdminClient({
    employees: [{ id: 'e1', name: 'Rider', telegram_chat_id: '111', status: 'active', sponsorship_status: 'not_sponsored', telegram_notifications_enabled: true }],
    salaryRecords: [{ employee_id: 'e1', month_year: '2026-07' }],
    deliveries,
    storageFiles: { 'payroll-slips/e1/2026-07.pdf': VALID_PDF },
  });
  return { client, deliveries };
}

const SLIP_BATCH = { action: 'salary_slip_send_batch', month_year: '2026-07', employee_ids: ['e1'] };

test('a 5xx ok:false sendDocument reply is ambiguous: the claim stays pending and nothing is resent', async () => {
  const { client, deliveries } = slipFixture();
  const originalFetch = global.fetch;
  let telegramCalls = 0;
  global.fetch = async () => {
    telegramCalls += 1;
    return { ok: false, status: 500, json: async () => ({ ok: false, description: 'Internal Server Error' }) };
  };
  try {
    const first = await executeTelegramSalarySlipAction(client, { bot_token: 'T', enabled: true }, SLIP_BATCH, {});
    assert.equal(first.results[0].error_code, 'delivery_state_unknown');
    assert.equal(deliveries.state.rows[0].status, 'pending');
    assert.equal(deliveries.state.rows[0].error_code, 'delivery_state_unknown');

    const second = await executeTelegramSalarySlipAction(client, { bot_token: 'T', enabled: true }, SLIP_BATCH, {});
    assert.equal(second.already_sent, 1);
    assert.equal(telegramCalls, 1);
  } finally {
    global.fetch = originalFetch;
  }
});

test('a 4xx ok:false sendDocument reply is a confirmed rejection that settles failed', async () => {
  const { client, deliveries } = slipFixture();
  const originalFetch = global.fetch;
  global.fetch = async () => ({ ok: false, status: 403, json: async () => ({ ok: false, description: 'bot was blocked by the user' }) });
  try {
    const result = await executeTelegramSalarySlipAction(client, { bot_token: 'T', enabled: true }, SLIP_BATCH, {});
    assert.equal(result.results[0].error_code, 'telegram_rejected');
    assert.equal(deliveries.state.rows[0].status, 'failed');
  } finally {
    global.fetch = originalFetch;
  }
});
