import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { createRequire } from 'node:module';
import { buildFuelIoHeaders } from '../../shared/fuelImportCore.js';
import { processTelegramUpdate } from './telegramWebhook.js';

const require = createRequire(import.meta.url);
const { Workbook } = require('exceljs');

const ADMIN_GROUP_ID = -100123456;
const settings = { bot_token: 'TEST_BOT_TOKEN', enabled: true, admin_group_id: ADMIN_GROUP_ID };

const SENDER_ID = 700123;
const SENDER_USER_ID = '77777777-7777-4777-8777-777777777777';

/** The linked, active operations account that holds fuel.can_edit, unless a test overrides a table. */
function actorTables(overrides = {}) {
  return {
    telegram_actor_mappings: [{
      id: 'mapping-1',
      user_id: SENDER_USER_ID,
      telegram_user_id: String(SENDER_ID),
      operations_enabled: true,
      executive_enabled: false,
      executive_domains: [],
      is_active: true,
      verified_at: '2026-08-01T00:00:00.000Z',
    }],
    profiles: [{ id: SENDER_USER_ID, name: 'مدير', is_active: true, is_super_admin: false }],
    user_permissions: [{ user_id: SENDER_USER_ID, permission_key: 'fuel', can_view: true, can_edit: true }],
    user_roles: [],
    ...overrides,
  };
}

function adminMessage(overrides = {}) {
  return {
    message_id: 1,
    chat: { id: ADMIN_GROUP_ID, type: 'supergroup' },
    from: { id: SENDER_ID },
    ...overrides,
  };
}

function adminUpdate(messageOverrides = {}, updateId = 1) {
  return { update_id: updateId, message: adminMessage(messageOverrides) };
}

/** Builds a fixture .xlsx as a Buffer entirely in-memory via ExcelJS — no binary fixture files. */
async function buildWorkbookBuffer(rows) {
  const workbook = new Workbook();
  const worksheet = workbook.addWorksheet('sheet1');
  worksheet.addRows(rows);
  return workbook.xlsx.writeBuffer();
}

function createTelegramFetch({ fileBuffer } = {}) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    if (url.includes('/file/bot')) {
      calls.push({ url, kind: 'download' });
      if (!fileBuffer) return { ok: false };
      const arrayBuffer = fileBuffer.buffer.slice(fileBuffer.byteOffset, fileBuffer.byteOffset + fileBuffer.byteLength);
      return { ok: true, arrayBuffer: async () => arrayBuffer };
    }
    const body = init?.body ? JSON.parse(init.body) : undefined;
    calls.push({ url, body });
    if (url.endsWith('/getFile')) {
      return { ok: true, json: async () => ({ ok: true, result: { file_path: 'documents/test.xlsx' } }) };
    }
    return { ok: true, json: async () => ({ ok: true, result: { message_id: 1 } }) };
  };
  return { calls, fetchImpl };
}

/** A tiny in-memory table engine — enough to exercise the real filter chains this feature issues. */
function createFakeAdminClient(initialTables = {}) {
  const state = Object.fromEntries(Object.entries({ ...actorTables(), ...initialTables }).map(([table, rows]) => [table, [...rows]]));
  const upsertCalls = [];

  function applyFilter(row, filter) {
    const [kind, ...args] = filter;
    if (kind === 'eq') return row[args[0]] === args[1];
    if (kind === 'gte') return row[args[0]] !== null && row[args[0]] !== undefined && row[args[0]] >= args[1];
    if (kind === 'lte') return row[args[0]] !== null && row[args[0]] !== undefined && row[args[0]] <= args[1];
    if (kind === 'is') return args[1] === null ? (row[args[0]] === null || row[args[0]] === undefined) : row[args[0]] === args[1];
    if (kind === 'or') {
      return args[0].split(',').some((clause) => {
        const [field, op, value] = clause.split('.');
        if (op === 'is') return value === 'null' ? (row[field] === null || row[field] === undefined) : row[field] === value;
        if (op === 'gte') return row[field] !== null && row[field] !== undefined && row[field] >= value;
        return false;
      });
    }
    return true;
  }

  function createQuery(table) {
    const filters = [];
    let mode = 'select';
    let range = null;

    const resolve = () => {
      let rows = (state[table] ?? []).filter((row) => filters.every((f) => applyFilter(row, f)));
      if (mode === 'delete') {
        state[table] = (state[table] ?? []).filter((row) => !rows.includes(row));
      }
      if (range) rows = rows.slice(range[0], range[1] + 1);
      return rows;
    };

    const query = {
      select() { return query; },
      eq(field, value) { filters.push(['eq', field, value]); return query; },
      gte(field, value) { filters.push(['gte', field, value]); return query; },
      lte(field, value) { filters.push(['lte', field, value]); return query; },
      is(field, value) { filters.push(['is', field, value]); return query; },
      or(expr) { filters.push(['or', expr]); return query; },
      order() { return query; },
      range(from, to) { range = [from, to]; return query; },
      delete() { mode = 'delete'; return query; },
      upsert(payload, opts) {
        upsertCalls.push({ table, payload, opts });
        const rows = Array.isArray(payload) ? payload : [payload];
        rows.forEach((row) => {
          const key = opts?.onConflict;
          if (key) {
            const keyFields = key.split(',');
            const idx = (state[table] ?? []).findIndex((existing) => keyFields.every((f) => existing[f] === row[f]));
            if (idx >= 0) { state[table][idx] = { ...state[table][idx], ...row }; return; }
          }
          state[table] = [...(state[table] ?? []), row];
        });
        return Promise.resolve({ error: null });
      },
      maybeSingle() {
        const rows = resolve();
        return Promise.resolve({ data: rows[0] ?? null, error: null });
      },
      then(onFulfilled, onRejected) {
        return Promise.resolve({ data: resolve(), error: null }).then(onFulfilled, onRejected);
      },
    };
    return query;
  }

  return { state, upsertCalls, from(table) { return createQuery(table); } };
}

test('/import_km with a valid month stores the pending import and confirms it', async () => {
  const adminClient = createFakeAdminClient({ telegram_pending_fuel_imports: [] });
  const telegram = createTelegramFetch();
  const currentMonthParts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit',
  }).formatToParts(new Date());
  const year = Number(currentMonthParts.find((part) => part.type === 'year').value);
  const month = Number(currentMonthParts.find((part) => part.type === 'month').value);
  const period = `${year}-${String(month).padStart(2, '0')}`;

  const outcome = await processTelegramUpdate({
    adminClient,
    settings,
    update: adminUpdate({ text: `/import_km ${period}` }),
    fetchImpl: telegram.fetchImpl,
  });

  assert.equal(outcome.handled, true);
  assert.equal(adminClient.state.telegram_pending_fuel_imports.length, 1);
  assert.deepEqual(adminClient.state.telegram_pending_fuel_imports[0], {
    telegram_chat_id: ADMIN_GROUP_ID,
    metric: 'km',
    year,
    month,
    day: null,
    expires_at: adminClient.state.telegram_pending_fuel_imports[0].expires_at,
  });
  const sendMsg = telegram.calls.find((c) => c.url.includes('sendMessage'));
  assert.match(sendMsg.body.text, /كيلومترات/u);
  assert.ok(sendMsg.body.text.includes(period));
});

test('/import_fuel with no date asks for one and stores nothing', async () => {
  const adminClient = createFakeAdminClient({ telegram_pending_fuel_imports: [] });
  const telegram = createTelegramFetch();

  await processTelegramUpdate({
    adminClient,
    settings,
    update: adminUpdate({ text: '/import_fuel' }),
    fetchImpl: telegram.fetchImpl,
  });

  assert.equal(adminClient.state.telegram_pending_fuel_imports.length, 0);
  const sendMsg = telegram.calls.find((c) => c.url.includes('sendMessage'));
  assert.match(sendMsg.body.text, /حدد الشهر أو اليوم/u);
});

test('a document upload with no preceding command asks the admin to run the command first', async () => {
  const adminClient = createFakeAdminClient({ telegram_pending_fuel_imports: [] });
  const telegram = createTelegramFetch();

  const outcome = await processTelegramUpdate({
    adminClient,
    settings,
    update: adminUpdate({ document: { file_id: 'f1', file_name: 'fuel.xlsx' } }),
    fetchImpl: telegram.fetchImpl,
  });

  assert.equal(outcome.handled, true);
  const sendMsg = telegram.calls.find((c) => c.url.includes('sendMessage'));
  assert.match(sendMsg.body.text, /أرسل الأمر أولاً/u);
  assert.equal(telegram.calls.some((c) => c.kind === 'download'), false);
});

test('a document upload with an expired pending row behaves as if there were none', async () => {
  const expired = new Date(Date.now() - 60_000).toISOString();
  const adminClient = createFakeAdminClient({
    telegram_pending_fuel_imports: [{
      telegram_chat_id: ADMIN_GROUP_ID, metric: 'km', year: 2026, month: 7, day: null, expires_at: expired,
    }],
  });
  const telegram = createTelegramFetch();

  await processTelegramUpdate({
    adminClient,
    settings,
    update: adminUpdate({ document: { file_id: 'f1', file_name: 'fuel.xlsx' } }),
    fetchImpl: telegram.fetchImpl,
  });

  const sendMsg = telegram.calls.find((c) => c.url.includes('sendMessage'));
  assert.match(sendMsg.body.text, /أرسل الأمر أولاً/u);
});

test('non-.xlsx documents in the admin group are ignored silently', async () => {
  const adminClient = createFakeAdminClient({ telegram_pending_fuel_imports: [] });
  const telegram = createTelegramFetch();

  const outcome = await processTelegramUpdate({
    adminClient,
    settings,
    update: adminUpdate({ document: { file_id: 'f1', file_name: 'invoice.pdf' } }),
    fetchImpl: telegram.fetchImpl,
  });

  assert.equal(outcome.handled, true);
  assert.equal(telegram.calls.length, 0);
});

test('a bare document with no caption/text/photo is no longer ignored by the top-level gate', async () => {
  const adminClient = createFakeAdminClient({ telegram_pending_fuel_imports: [] });
  const telegram = createTelegramFetch();

  const outcome = await processTelegramUpdate({
    adminClient,
    settings,
    update: adminUpdate({ document: { file_id: 'f1', file_name: 'invoice.pdf' } }),
    fetchImpl: telegram.fetchImpl,
  });

  // Reaches the admin-group document branch (and is silently ignored there for
  // a non-.xlsx file) rather than being dropped at the very first ignore-check.
  assert.notDeepEqual(outcome, { ignored: true });
});

test('a document sent outside the admin group is untouched by fuel-import handling', async () => {
  const adminClient = createFakeAdminClient({ telegram_pending_fuel_imports: [] });
  const telegram = createTelegramFetch();

  const outcome = await processTelegramUpdate({
    adminClient,
    settings,
    update: {
      update_id: 5,
      message: {
        message_id: 5,
        chat: { id: 999999, type: 'group' },
        document: { file_id: 'f1', file_name: 'fuel.xlsx' },
      },
    },
    fetchImpl: telegram.fetchImpl,
  });

  assert.deepEqual(outcome, { ignored: true });
  assert.equal(telegram.calls.length, 0);
});

test('full happy path: a single-day km upload matches by name and by plate, then upserts and reports', async () => {
  const expiresAt = new Date(Date.now() + 60_000).toISOString();
  const employees = [
    { id: 'emp-ahmed', name: 'أحمد محمد', sponsorship_status: 'active', status: 'active', job_title: 'مندوب' },
    { id: 'emp-mahmoud', name: 'محمود علي', sponsorship_status: 'active', status: 'active', job_title: 'مندوب' },
    { id: 'emp-excluded', name: 'موظف مستبعد', sponsorship_status: 'active', status: 'inactive', job_title: 'مندوب' },
  ];
  const assignments = [
    {
      employee_id: 'emp-mahmoud', start_date: '2026-07-01', end_date: null, vehicles: { plate_number: 'ABC123' },
    },
  ];
  const adminClient = createFakeAdminClient({
    telegram_pending_fuel_imports: [{
      telegram_chat_id: ADMIN_GROUP_ID, metric: 'km', year: 2026, month: 7, day: 15, expires_at: expiresAt,
    }],
    employees,
    vehicle_assignments: assignments,
    vehicle_mileage_daily: [],
  });

  const rows = [
    buildFuelIoHeaders([15]),
    ['احمد محمد', '', 42],
    ['', 'abc123', 17],
  ];
  const fileBuffer = await buildWorkbookBuffer(rows);
  const telegram = createTelegramFetch({ fileBuffer });

  const outcome = await processTelegramUpdate({
    adminClient,
    settings,
    update: adminUpdate({ document: { file_id: 'f1', file_name: 'fuel_day15.xlsx' } }),
    fetchImpl: telegram.fetchImpl,
  });

  assert.equal(outcome.handled, true);
  assert.equal(adminClient.state.telegram_pending_fuel_imports.length, 0, 'pending row must be consumed');

  const savedRows = adminClient.state.vehicle_mileage_daily;
  assert.equal(savedRows.length, 2);
  const ahmedRow = savedRows.find((r) => r.employee_id === 'emp-ahmed');
  const mahmoudRow = savedRows.find((r) => r.employee_id === 'emp-mahmoud');
  assert.equal(ahmedRow.km_total, 42);
  assert.equal(ahmedRow.date, '2026-07-15');
  assert.equal(mahmoudRow.km_total, 17);

  const sendMsg = telegram.calls.find((c) => c.url.includes('sendMessage'));
  assert.match(sendMsg.body.text, /كيلومترات/u);
  assert.match(sendMsg.body.text, /2026-07-15/u);
  assert.match(sendMsg.body.text, /تم الحفظ: 2/u);
});

test('resolves a plate-identified row via plate_number_en when the stored plate_number is Arabic-only', async () => {
  const expiresAt = new Date(Date.now() + 60_000).toISOString();
  const employees = [
    { id: 'emp-mahmoud', name: 'محمود علي', sponsorship_status: 'active', status: 'active', job_title: 'مندوب' },
  ];
  const assignments = [
    {
      employee_id: 'emp-mahmoud',
      start_date: '2026-07-01',
      end_date: null,
      vehicles: { plate_number: 'م ح ٣٤٥', plate_number_en: 'ABC123' },
    },
  ];
  const adminClient = createFakeAdminClient({
    telegram_pending_fuel_imports: [{
      telegram_chat_id: ADMIN_GROUP_ID, metric: 'km', year: 2026, month: 7, day: 15, expires_at: expiresAt,
    }],
    employees,
    vehicle_assignments: assignments,
    vehicle_mileage_daily: [],
  });

  const rows = [buildFuelIoHeaders([15]), ['', 'abc123', 17]];
  const fileBuffer = await buildWorkbookBuffer(rows);
  const telegram = createTelegramFetch({ fileBuffer });

  const outcome = await processTelegramUpdate({
    adminClient,
    settings,
    update: adminUpdate({ document: { file_id: 'f1', file_name: 'fuel_day15.xlsx' } }),
    fetchImpl: telegram.fetchImpl,
  });

  assert.equal(outcome.handled, true);
  const savedRows = adminClient.state.vehicle_mileage_daily;
  assert.equal(savedRows.length, 1);
  assert.equal(savedRows[0].employee_id, 'emp-mahmoud');
  assert.equal(savedRows[0].km_total, 17);
});

test('a header-mismatch workbook is rejected and still consumes the pending row', async () => {
  const expiresAt = new Date(Date.now() + 60_000).toISOString();
  const adminClient = createFakeAdminClient({
    telegram_pending_fuel_imports: [{
      telegram_chat_id: ADMIN_GROUP_ID, metric: 'fuel', year: 2026, month: 7, day: null, expires_at: expiresAt,
    }],
    employees: [],
    vehicle_assignments: [],
    vehicle_mileage_daily: [],
  });

  // Non-matrix headers (no day columns or name/plate columns).
  const fileBuffer = await buildWorkbookBuffer([
    ['العنوان', 'ملاحظات', 'التاريخ'],
    ['بيانات غير صحيحة', 'اختبار', '2026-07-01'],
  ]);
  const telegram = createTelegramFetch({ fileBuffer });

  await processTelegramUpdate({
    adminClient,
    settings,
    update: adminUpdate({ document: { file_id: 'f1', file_name: 'fuel.xlsx' } }),
    fetchImpl: telegram.fetchImpl,
  });

  assert.equal(adminClient.state.telegram_pending_fuel_imports.length, 0);
  const sendMsg = telegram.calls.find((c) => c.url.includes('sendMessage'));
  assert.match(sendMsg.body.text, /هيكل الملف غير صحيح/u);
});

test('unmatched names and unresolved plate-days are excluded from import and listed in the report', async () => {
  const expiresAt = new Date(Date.now() + 60_000).toISOString();
  const employees = [
    { id: 'emp-ahmed', name: 'أحمد محمد', sponsorship_status: 'active', status: 'active', job_title: 'مندوب' },
  ];
  const adminClient = createFakeAdminClient({
    telegram_pending_fuel_imports: [{
      telegram_chat_id: ADMIN_GROUP_ID, metric: 'km', year: 2026, month: 7, day: 15, expires_at: expiresAt,
    }],
    employees,
    vehicle_assignments: [], // no assignment history at all -> plate cannot resolve
    vehicle_mileage_daily: [],
  });

  const rows = [
    buildFuelIoHeaders([15]),
    ['احمد محمد', '', 10],
    ['شخص غير معروف', '', 5],
    ['', 'ZZZ999', 3],
  ];
  const fileBuffer = await buildWorkbookBuffer(rows);
  const telegram = createTelegramFetch({ fileBuffer });

  await processTelegramUpdate({
    adminClient,
    settings,
    update: adminUpdate({ document: { file_id: 'f1', file_name: 'fuel.xlsx' } }),
    fetchImpl: telegram.fetchImpl,
  });

  const savedRows = adminClient.state.vehicle_mileage_daily;
  assert.equal(savedRows.length, 1);
  assert.equal(savedRows[0].employee_id, 'emp-ahmed');

  const sendMsg = telegram.calls.find((c) => c.url.includes('sendMessage'));
  assert.match(sendMsg.body.text, /أسماء غير معروفة/u);
  assert.match(sendMsg.body.text, /شخص غير معروف/u);
  assert.match(sendMsg.body.text, /أيام لوحات غير محلولة/u);
});

describe('fuel import authorization', () => {
  const deniedCases = [
    ['an unlinked sender', actorTables({ telegram_actor_mappings: [] })],
    ['a sender whose profile is inactive', actorTables({
      profiles: [{ id: SENDER_USER_ID, name: 'مدير', is_active: false, is_super_admin: false }],
    })],
    ['an account without fuel.can_edit', actorTables({
      user_permissions: [{ user_id: SENDER_USER_ID, permission_key: 'fuel', can_view: true, can_edit: false }],
    })],
    ['an account with no fuel row', actorTables({ user_permissions: [] })],
    ['an admin-role account with no fuel row', actorTables({
      user_permissions: [], user_roles: [{ user_id: SENDER_USER_ID, role: 'admin' }],
    })],
    ['a link without the operations role', actorTables({
      telegram_actor_mappings: [{ ...actorTables().telegram_actor_mappings[0], operations_enabled: false }],
    })],
  ];

  for (const [label, tables] of deniedCases) {
    test(`/import_km from ${label} is refused and stores nothing`, async () => {
      const adminClient = createFakeAdminClient({ telegram_pending_fuel_imports: [], ...tables });
      const telegram = createTelegramFetch();
      const now = new Date();
      const period = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;

      const outcome = await processTelegramUpdate({
        adminClient, settings, update: adminUpdate({ text: `/import_km ${period}` }), fetchImpl: telegram.fetchImpl,
      });

      assert.equal(outcome.handled, true);
      assert.equal(adminClient.state.telegram_pending_fuel_imports.length, 0);
      const sent = telegram.calls.filter((c) => c.url.includes('sendMessage'));
      assert.equal(sent.length, 1);
      assert.match(sent[0].body.text, /غير مصرّح/u);
    });

    test(`a fuel workbook from ${label} is refused, downloads nothing and keeps the pending row`, async () => {
      const pending = {
        telegram_chat_id: ADMIN_GROUP_ID, metric: 'km', year: 2026, month: 7, day: null,
        expires_at: new Date(Date.now() + 600_000).toISOString(),
      };
      const adminClient = createFakeAdminClient({ telegram_pending_fuel_imports: [pending], ...tables });
      const telegram = createTelegramFetch();

      await processTelegramUpdate({
        adminClient,
        settings,
        update: adminUpdate({ document: { file_id: 'f1', file_name: 'fuel.xlsx' } }),
        fetchImpl: telegram.fetchImpl,
      });

      assert.equal(adminClient.state.telegram_pending_fuel_imports.length, 1);
      assert.equal(telegram.calls.some((c) => c.kind === 'download' || c.url.endsWith('/getFile')), false);
      assert.match(telegram.calls.find((c) => c.url.includes('sendMessage')).body.text, /غير مصرّح/u);
    });
  }

  test('/import_fuel from a message with no sender is refused', async () => {
    const adminClient = createFakeAdminClient({ telegram_pending_fuel_imports: [] });
    const telegram = createTelegramFetch();
    await processTelegramUpdate({
      adminClient, settings, update: adminUpdate({ text: '/import_fuel', from: undefined }), fetchImpl: telegram.fetchImpl,
    });
    assert.equal(adminClient.state.telegram_pending_fuel_imports.length, 0);
    assert.match(telegram.calls.find((c) => c.url.includes('sendMessage')).body.text, /غير مصرّح/u);
  });

  test('a Super Admin without an explicit fuel row may start an import', async () => {
    const adminClient = createFakeAdminClient({
      telegram_pending_fuel_imports: [],
      ...actorTables({
        user_permissions: [],
        profiles: [{ id: SENDER_USER_ID, name: 'مدير', is_active: true, is_super_admin: true }],
      }),
    });
    const telegram = createTelegramFetch();
    const now = new Date();
    const period = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    await processTelegramUpdate({
      adminClient, settings, update: adminUpdate({ text: `/import_fuel ${period}` }), fetchImpl: telegram.fetchImpl,
    });
    assert.equal(adminClient.state.telegram_pending_fuel_imports.length, 1);
  });

  test('a non-workbook document from an unauthorised sender is still ignored silently', async () => {
    const adminClient = createFakeAdminClient({ telegram_pending_fuel_imports: [], ...actorTables({ telegram_actor_mappings: [] }) });
    const telegram = createTelegramFetch();
    await processTelegramUpdate({
      adminClient,
      settings,
      update: adminUpdate({ document: { file_id: 'f1', file_name: 'invoice.pdf' } }),
      fetchImpl: telegram.fetchImpl,
    });
    assert.equal(telegram.calls.length, 0);
  });
});
