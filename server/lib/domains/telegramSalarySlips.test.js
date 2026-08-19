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

function createAdminClient({ employees, salaryRecords, deliveries, storageFiles = {} }) {
  const tables = {
    employees: makeTable(employees),
    salary_records: makeTable(salaryRecords),
    telegram_salary_slip_deliveries: deliveries,
  };
  return {
    from(table) {
      if (!tables[table]) throw new Error(`Unexpected table: ${table}`);
      return tables[table].builder();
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

test('salary_slip_send_batch sends only to eligible riders with an available slip, resolving chat id from employee_id — never client-supplied', async () => {
  const storageFiles = { 'payroll-slips/e1/2026-07.pdf': VALID_PDF };
  const deliveries = makeTable([]);
  const client = createAdminClient({
    employees: [
      { id: 'e1', name: 'Ready Rider', telegram_chat_id: '111', status: 'active', sponsorship_status: 'not_sponsored', telegram_notifications_enabled: true, preferred_language: 'ar' },
    ],
    salaryRecords: [{ employee_id: 'e1', month_year: '2026-07' }],
    deliveries,
    storageFiles,
  });

  const fetchCalls = [];
  const originalFetch = global.fetch;
  global.fetch = async (url, opts) => {
    fetchCalls.push({ url, opts });
    return { ok: true, json: async () => ({ ok: true, result: { message_id: 42 } }) };
  };
  try {
    const result = await executeTelegramSalarySlipAction(
      client, { bot_token: 'TEST_TOKEN', enabled: true },
      { action: 'salary_slip_send_batch', month_year: '2026-07', employee_ids: ['e1'] },
      { actorUserId: 'admin-1' },
    );
    assert.equal(result.sent, 1);
    assert.equal(fetchCalls.length, 1);
    assert.match(fetchCalls[0].url, /sendDocument$/u);
    // The FormData carries chat_id resolved from the employee row — the request
    // never named a chat id at all, so there is nothing for a caller to forge.
    assert.equal(fetchCalls[0].opts.body.get('chat_id'), '111');
    assert.equal(deliveries.state.rows[0].status, 'sent');
    assert.equal(deliveries.state.rows[0].sent_by, 'admin-1');
  } finally {
    global.fetch = originalFetch;
  }
});

test('a second send for the same employee+month is blocked without force, and force supersedes then resends', async () => {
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
    const withoutForce = await executeTelegramSalarySlipAction(
      client, { bot_token: 'T', enabled: true },
      { action: 'salary_slip_send_batch', month_year: '2026-07', employee_ids: ['e1'] },
      {},
    );
    assert.equal(withoutForce.already_sent, 1);
    assert.equal(withoutForce.sent, 0);

    const withForce = await executeTelegramSalarySlipAction(
      client, { bot_token: 'T', enabled: true },
      { action: 'salary_slip_send_batch', month_year: '2026-07', employee_ids: ['e1'], force: true },
      {},
    );
    assert.equal(withForce.sent, 1, 'an explicit force resend is a deliberate, separate send');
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
