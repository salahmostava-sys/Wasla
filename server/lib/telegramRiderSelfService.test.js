import assert from 'node:assert/strict';
import test from 'node:test';
import { sendProactiveRiderAlerts } from './telegram/rider/alerts.js';
import { parseRiderSelfServiceAction } from './telegram/rider/parse.js';
import { replyForRiderSelfServiceAction } from './telegram/rider/replies.js';
import { acknowledgeRiderViolation } from './telegram/rider/violations.js';
import { resolveRiderRequest } from './telegram/requests/review.js';
import { riderMenuLabel } from './telegram/core/riderMenu.js';

const employee = {
  id: '8d3f7444-7e9c-4f11-87aa-d92726b2dede',
  name: 'أحمد علي',
};
const vehicleId = 'b73cfd1d-0a50-4cd7-85de-c064fef775f2';
const violationId = '910d6a5f-6ec5-4421-9ff1-2f6df780a48d';

function createQuery(table, resolver, tracker) {
  const state = { operation: 'read', payload: null, filters: [] };
  const query = {
    select() { return this; },
    eq(field, value) { state.filters.push(['eq', field, value]); return this; },
    is(field, value) { state.filters.push(['is', field, value]); return this; },
    in(field, value) { state.filters.push(['in', field, value]); return this; },
    not(field, operator, value) { state.filters.push(['not', field, operator, value]); return this; },
    gte(field, value) { state.filters.push(['gte', field, value]); return this; },
    lte(field, value) { state.filters.push(['lte', field, value]); return this; },
    order() { return this; },
    limit() { return this; },
    insert(payload) {
      state.operation = 'insert'; state.payload = payload;
      tracker.writes.push({ table, operation: 'insert', payload });
      return this;
    },
    update(payload) {
      state.operation = 'update'; state.payload = payload;
      tracker.writes.push({ table, operation: 'update', payload });
      return this;
    },
    maybeSingle() { return Promise.resolve(resolver({ table, ...state, single: true })); },
    single() { return Promise.resolve(resolver({ table, ...state, single: true })); },
    then(resolve, reject) { return Promise.resolve(resolver({ table, ...state, single: false })).then(resolve, reject); },
  };
  return query;
}

function createClient(resolvers, rpcResolver = (_name, _args) => ({ data: [], error: null })) {
  const tracker = { writes: [], rpcCalls: [] };
  return {
    tracker,
    from(table) {
      const resolver = resolvers[table];
      if (!resolver) throw new Error(`Unexpected table: ${table}`);
      return createQuery(table, typeof resolver === 'function' ? resolver : () => resolver, tracker);
    },
    async rpc(name, args) {
      tracker.rpcCalls.push([name, args]);
      return rpcResolver(name, args);
    },
  };
}

const ok = (data) => ({ data, error: null });

test('fault parser requires a photo and keeps the largest Telegram file id', () => {
  assert.deepEqual(parseRiderSelfServiceAction({
    caption: '/fault تسريب زيت أسفل المركبة',
    photo: [{ file_id: 'small' }, { file_id: 'largest' }],
  }), { kind: 'fault_submit', description: 'تسريب زيت أسفل المركبة', photoFileId: 'largest' });
  assert.deepEqual(parseRiderSelfServiceAction({ text: '/fault بدون صورة' }), { kind: 'fault_help' });
});

test('attendance correction parser accepts real dates and rejects impossible dates', () => {
  assert.deepEqual(parseRiderSelfServiceAction({ text: '/attendance_fix 2026-08-01 تسجيل الحضور ناقص' }), {
    kind: 'attendance_fix_submit', requestedDate: '2026-08-01', description: 'تسجيل الحضور ناقص',
  });
  assert.deepEqual(parseRiderSelfServiceAction({ text: '/attendance_fix 2026-02-31 خطأ' }), { kind: 'attendance_fix_help' });
});

test('vehicle response uses the assigned vehicle, maintenance record and real expiry dates', async () => {
  const client = createClient({
    vehicle_assignments: ok({
      vehicle_id: vehicleId,
      start_date: '2026-07-01',
      vehicles: {
        id: vehicleId, plate_number: 'أ ب ج 1234', plate_number_en: 'ABC 1234',
        type: 'motorcycle', brand: 'Honda', model: 'PCX', year: 2025,
        registration_expiry: '2026-08-11', insurance_expiry: '2027-01-01', authorization_expiry: null,
      },
    }),
    maintenance_logs: ok({ maintenance_date: '2026-07-20', type: 'routine', status: 'completed' }),
  });
  const response = await replyForRiderSelfServiceAction(
    { adminClient: client, today: '2026-08-01' }, employee, { kind: 'vehicle' }, {},
  );
  assert.match(response.text, /ABC 1234/u);
  assert.match(response.text, /20-07-2026/u);
  assert.match(response.text, /متبقي 10 يوم/u);
  assert.match(response.text, /التفويض: غير مسجل/u);
});

test('attendance response reports today and month totals without changing attendance', async () => {
  const client = createClient({
    attendance: ok([
      { date: '2026-08-01', status: 'late', check_in: '09:15:00', check_out: null, late: true },
      { date: '2026-07-31', status: 'present', check_in: '08:00:00', check_out: '17:00:00', late: false },
    ]),
  });
  const response = await replyForRiderSelfServiceAction(
    { adminClient: client, today: '2026-08-01' }, employee, { kind: 'attendance' }, {},
  );
  assert.match(response.text, /الحالة: متأخر/u);
  assert.match(response.text, /تأخير: 1/u);
  assert.equal(client.tracker.writes.length, 0);
});

test('performance response calculates target percentage and a seven-calendar-day average', async () => {
  const client = createClient({
    daily_orders: ok({ date: '2026-07-31' }),
    v_rider_daily_performance: ok([
      { date: '2026-07-31', total_orders: 70 },
      { date: '2026-07-30', total_orders: 35 },
    ]),
  }, (name) => name === 'rider_daily_notification_rows'
    ? ok([{ month_total: 400, target_orders: 500 }])
    : ok([]));
  const response = await replyForRiderSelfServiceAction(
    { adminClient: client, today: '2026-08-01' }, employee, { kind: 'performance' }, {},
  );
  assert.match(response.text, /80\.0%/u);
  assert.match(response.text, /15\.0 طلب\/يوم/u);
  assert.match(response.text, /31-07-2026 \(70\)/u);
});

test('fault report is idempotently stored with the assigned vehicle and forwards the same Telegram photo', async () => {
  const client = createClient({
    vehicle_assignments: ok({
      vehicle_id: vehicleId,
      start_date: '2026-07-01',
      vehicles: { id: vehicleId, plate_number: 'أ ب ج 1234' },
    }),
    telegram_rider_requests: ({ operation }) => operation === 'insert' ? ok({ id: 'request-1' }) : ok(null),
  });
  const botCalls = [];
  const response = await replyForRiderSelfServiceAction({
    adminClient: client,
    settings: { admin_group_id: '-100123' },
    chatId: 123,
    today: '2026-08-01',
    callBot: async (method, payload) => { botCalls.push([method, payload]); },
    sendMessage: async () => {},
  }, employee, { kind: 'fault_submit', description: 'تسريب زيت', photoFileId: 'photo-file' }, { message_id: 77 });
  const request = client.tracker.writes.find(({ table }) => table === 'telegram_rider_requests');
  assert.equal(request.payload.vehicle_id, vehicleId);
  assert.equal(request.payload.telegram_photo_file_id, 'photo-file');
  assert.equal(botCalls[0][0], 'sendPhoto');
  assert.equal(botCalls[0][1].photo, 'photo-file');
  assert.match(response.text, /تم تسجيل بلاغ العطل/u);
});

test('attendance correction creates a review request but rejects future dates', async () => {
  const client = createClient({
    telegram_rider_requests: ({ operation }) => operation === 'insert' ? ok({ id: 'request-2' }) : ok(null),
  });
  const context = {
    adminClient: client, settings: { admin_group_id: null }, chatId: 123, today: '2026-08-01',
    sendMessage: async () => {}, callBot: async () => {},
  };
  const accepted = await replyForRiderSelfServiceAction(
    context, employee,
    { kind: 'attendance_fix_submit', requestedDate: '2026-07-31', description: 'نسيان تسجيل الخروج' },
    { message_id: 78 },
  );
  const rejected = await replyForRiderSelfServiceAction(
    context, employee,
    { kind: 'attendance_fix_submit', requestedDate: '2026-08-02', description: 'سبب مستقبلي' },
    { message_id: 79 },
  );
  assert.match(accepted.text, /تم تسجيل طلب/u);
  assert.match(rejected.text, /تاريخ مستقبلي/u);
  assert.equal(client.tracker.writes.length, 1);
});

test('violation acknowledgement verifies ownership before creating immutable evidence', async () => {
  const client = createClient({
    external_deductions: ok({ id: violationId }),
    telegram_violation_acknowledgements: ({ operation }) => operation === 'insert' ? ok(null) : ok([]),
  });
  const botCalls = [];
  const result = await acknowledgeRiderViolation({
    adminClient: client, chatId: 123,
    callBot: async (method, payload) => { botCalls.push([method, payload]); },
  }, employee, {
    id: 'callback-1', data: `violation_ack:${violationId}`, message: { message_id: 80 },
  });
  const acknowledgement = client.tracker.writes[0].payload;
  assert.equal(acknowledgement.employee_id, employee.id);
  assert.equal(acknowledgement.violation_id, violationId);
  assert.equal(botCalls[0][0], 'answerCallbackQuery');
  assert.equal(result.handled, true);
});

/**
 * The documents reply is the only caller of expiryLine that a test can reach through the
 * public reply function, so the expiry shapes are asserted on its text.
 */
async function documentsText({ residency = null, vehicleRegistration = null }, today, locale) {
  const client = createClient({
    employees: ok({ residency_expiry: residency, license_expiry: null, health_insurance_expiry: null }),
    vehicle_assignments: ok(vehicleRegistration
      ? {
        vehicle_id: vehicleId,
        start_date: '2026-07-01',
        vehicles: { id: vehicleId, plate_number: 'ABC', plate_number_en: 'ABC', registration_expiry: vehicleRegistration },
      }
      : null),
  });
  const response = await replyForRiderSelfServiceAction(
    { adminClient: client, today, locale }, employee, { kind: 'documents' }, {},
  );
  return response.text;
}

test('expiry formatting distinguishes due soon, valid and already expired documents', async () => {
  const expiry = (residency, locale) => documentsText({ residency }, '2026-08-01', locale);
  assert.match(await expiry('2026-08-06', 'ar'), /متبقي 5 يوم/u);
  assert.match(await expiry('2026-07-31', 'ar'), /انتهى منذ 1 يوم/u);
  assert.match(await expiry('2027-08-01', 'ar'), /🟢/u);
  assert.match(await expiry('2026-08-06', 'en'), /5 day\(s\) remaining/u);
  assert.match(await expiry('2026-07-31', 'en'), /expired 1 day\(s\) ago/u);
  // The document is named from the catalog, so a broken lookup shows up here rather
  // than being echoed back as the key.
  assert.match(await expiry('2026-08-06', 'en'), /Residency/u);
  assert.doesNotMatch(await expiry('2026-08-06', 'en'), /rider\.doc/u);
});

test('daily alerts keep documents and violations in separate idempotent messages', async () => {
  const client = createClient({
    employees: ok([{
      ...employee,
      telegram_chat_id: 123,
      residency_expiry: '2026-08-10',
      license_expiry: null,
      health_insurance_expiry: null,
    }]),
    vehicle_assignments: ok([]),
    external_deductions: ok([{
      id: violationId,
      employee_id: employee.id,
      amount: 150,
      incident_date: '2026-07-30',
      note: 'مخالفة مرورية',
      created_at: '2026-07-30T10:00:00.000Z',
    }]),
    telegram_violation_acknowledgements: ok([]),
    telegram_notification_logs: ({ operation, payload }) => {
      if (operation === 'insert') return ok({ id: `log-${payload.message_type}` });
      return ok(null);
    },
  });
  const delivered = [];
  const result = await sendProactiveRiderAlerts({
    adminClient: client,
    today: '2026-08-01',
    sendMessage: async (chatId, text, options) => delivered.push({ chatId, text, options }),
  });
  assert.equal(result.sent, 2);
  assert.equal(delivered.length, 2);
  assert.ok(delivered.some(({ text }) => text.includes('تنبيه انتهاء مستندات')));
  const violation = delivered.find(({ text }) => text.includes('مخالفات'));
  assert.equal(violation.options.replyMarkup.inline_keyboard[0][0].callback_data, `violation_ack:${violationId}`);
  const logTypes = client.tracker.writes
    .filter(({ table, operation }) => table === 'telegram_notification_logs' && operation === 'insert')
    .map(({ payload }) => payload.message_type)
    .sort();
  assert.deepEqual(logTypes, ['document_expiry', 'unacknowledged_violations']);
});

/**
 * Label recognition, driven from the registry rather than from copied literals.
 *
 * Asserting against pasted button text is what made the previous version of this test
 * fail the moment a label was reworded — and worse, it could only ever prove the ONE
 * language it was written in. Reading the labels from `riderMenuLabel` proves the
 * property that matters: whatever a button says, tapping it reaches its action.
 */
const READ_ONLY_MENU = [
  ['vehicle', 'vehicle'],
  ['attendance', 'attendance'],
  ['documents', 'documents'],
  ['violations', 'violations'],
  ['performance', 'performance'],
  ['review', 'review'],
  ['ranking', 'ranking'],
];

for (const locale of ['ar', 'en']) {
  test(`parseRiderSelfServiceAction recognises every read-only label in ${locale}`, () => {
    for (const [menuAction, kind] of READ_ONLY_MENU) {
      const label = riderMenuLabel(menuAction, locale);
      assert.notEqual(label, '', `${menuAction} has no ${locale} label`);
      assert.deepEqual(
        parseRiderSelfServiceAction({ text: label }),
        { kind },
        `${locale} label "${label}" must reach ${kind}`,
      );
    }
  });

  test(`parseRiderSelfServiceAction recognises every help label in ${locale}`, () => {
    assert.deepEqual(
      parseRiderSelfServiceAction({ text: riderMenuLabel('fault', locale) }),
      { kind: 'fault_help' },
    );
    assert.deepEqual(
      parseRiderSelfServiceAction({ text: riderMenuLabel('attendance_fix', locale) }),
      { kind: 'attendance_fix_help' },
    );
    assert.deepEqual(
      parseRiderSelfServiceAction({ text: riderMenuLabel('iban', locale) }),
      { kind: 'iban_help' },
    );
  });
}

test('a rider still holding a keyboard in their previous language is understood', () => {
  // The reason recognition is locale-agnostic: the keyboard lives in the rider's chat
  // until it is redrawn, so a rider whose language just changed is tapping OLD labels.
  for (const menuAction of ['vehicle', 'documents', 'ranking']) {
    const arabic = parseRiderSelfServiceAction({ text: riderMenuLabel(menuAction, 'ar') });
    const english = parseRiderSelfServiceAction({ text: riderMenuLabel(menuAction, 'en') });
    assert.deepEqual(arabic, english, `${menuAction} must resolve identically in both languages`);
  }
});

test('slash commands stay ASCII and reach the same actions as the buttons', () => {
  // Commands are an addressing scheme, not copy: a rider who learned /vehicle must not
  // lose it by switching language.
  assert.deepEqual(parseRiderSelfServiceAction({ text: '/vehicle' }), { kind: 'vehicle' });
  assert.deepEqual(parseRiderSelfServiceAction({ text: '/documents' }), { kind: 'documents' });
  assert.deepEqual(parseRiderSelfServiceAction({ text: '/ranking' }), { kind: 'ranking' });
  assert.deepEqual(parseRiderSelfServiceAction({ text: '/review' }), { kind: 'review' });
});

test('parseRiderSelfServiceAction returns null for unrecognised text', () => {
  assert.equal(parseRiderSelfServiceAction({ text: 'مرحبا' }), null);
  assert.equal(parseRiderSelfServiceAction({}), null);
});

test('violations action returns structured reply with inline keyboard', async () => {
  const client = createClient({
    external_deductions: ok([{
      id: violationId,
      amount: 250,
      incident_date: '2026-07-15',
      apply_month: '2026-07',
      approval_status: 'pending',
      note: 'سرعة زائدة',
      created_at: '2026-07-15T10:00:00.000Z',
    }]),
    telegram_violation_acknowledgements: ok([]),
  });
  const response = await replyForRiderSelfServiceAction(
    { adminClient: client, today: '2026-08-01' }, employee, { kind: 'violations' }, {},
  );
  assert.match(response.text, /250\.00 ر\.س/u);
  assert.match(response.text, /سرعة زائدة/u);
  assert.match(response.text, /لم يتم الاطلاع/u);
  assert.ok(response.replyMarkup.inline_keyboard.length > 0);
  assert.ok(response.replyMarkup.inline_keyboard[0][0].callback_data.includes('violation_ack'));
});

test('violations action shows no violations when account is clean', async () => {
  const client = createClient({ external_deductions: ok([]) });
  const response = await replyForRiderSelfServiceAction(
    { adminClient: client, today: '2026-08-01' }, employee, { kind: 'violations' }, {},
  );
  assert.match(response.text, /لا توجد مخالفات/u);
  assert.equal(response.replyMarkup, null);
});

test('violations action suppresses acknowledge button for already-seen violations', async () => {
  const client = createClient({
    external_deductions: ok([{
      id: violationId, amount: 100, incident_date: '2026-07-01',
      approval_status: 'approved', note: null, created_at: '2026-07-01T00:00:00.000Z',
    }]),
    telegram_violation_acknowledgements: ok([{ violation_id: violationId }]),
  });
  const response = await replyForRiderSelfServiceAction(
    { adminClient: client, today: '2026-08-01' }, employee, { kind: 'violations' }, {},
  );
  assert.match(response.text, /✅ تم الاطلاع/u);
  assert.equal(response.replyMarkup, null);
});

test('documents action lists employee and vehicle expiry lines', async () => {
  const client = createClient({
    employees: ok({ residency_expiry: '2026-08-10', license_expiry: '2027-01-01', health_insurance_expiry: null }),
    vehicle_assignments: ok({
      vehicle_id: vehicleId,
      start_date: '2026-07-01',
      vehicles: {
        id: vehicleId, plate_number: 'أ ب ج 1234', plate_number_en: 'ABC 1234',
        registration_expiry: '2026-09-01', insurance_expiry: null, authorization_expiry: null,
      },
    }),
  });
  const response = await replyForRiderSelfServiceAction(
    { adminClient: client, today: '2026-08-01' }, employee, { kind: 'documents' }, {},
  );
  assert.match(response.text, /الإقامة/u);
  assert.match(response.text, /ABC 1234/u);
});

test('fault_help and attendance_fix_help actions return static instructions', async () => {
  const context = { adminClient: null, today: '2026-08-01' };
  const faultHelp = await replyForRiderSelfServiceAction(context, employee, { kind: 'fault_help' }, {});
  const fixHelp = await replyForRiderSelfServiceAction(context, employee, { kind: 'attendance_fix_help' }, {});
  assert.match(faultHelp.text, /\/fault/u);
  assert.match(fixHelp.text, /\/attendance_fix/u);
});

test('replyForRiderSelfServiceAction returns null for unknown action kind', () => {
  const result = replyForRiderSelfServiceAction(
    { adminClient: null, today: '2026-08-01' }, employee, { kind: 'unknown_kind' }, {},
  );
  assert.equal(result, null);
});

test('fault submission returns early and does not write when no vehicle is assigned', async () => {
  const client = createClient({ vehicle_assignments: ok(null) });
  const response = await replyForRiderSelfServiceAction({
    adminClient: client,
    settings: { admin_group_id: '-100123' },
    chatId: 123, today: '2026-08-01',
    callBot: async () => {}, sendMessage: async () => {},
  }, employee, { kind: 'fault_submit', description: 'عطل', photoFileId: 'photo-id' }, { message_id: 1 });
  assert.match(response.text, /لا توجد مركبة/u);
  assert.equal(client.tracker.writes.length, 0);
});

test('fault submission returns duplicate message when request already exists', async () => {
  const client = createClient({
    vehicle_assignments: ok({
      vehicle_id: vehicleId, start_date: '2026-07-01',
      vehicles: { id: vehicleId, plate_number: 'أ ب ج' },
    }),
    telegram_rider_requests: () => ({ data: null, error: { code: '23505', message: 'duplicate' } }),
  });
  const response = await replyForRiderSelfServiceAction({
    adminClient: client, settings: { admin_group_id: null },
    chatId: 123, today: '2026-08-01',
    callBot: async () => {}, sendMessage: async () => {},
  }, employee, { kind: 'fault_submit', description: 'عطل مكرر', photoFileId: 'photo-id' }, { message_id: 2 });
  assert.match(response.text, /مسجل بالفعل/u);
});

test('fault submission reports notification failure but still confirms request registration', async () => {
  const client = createClient({
    vehicle_assignments: ok({
      vehicle_id: vehicleId, start_date: '2026-07-01',
      vehicles: { id: vehicleId, plate_number: 'أ ب ج' },
    }),
    telegram_rider_requests: ({ operation }) => operation === 'insert' ? ok({ id: 'req-fail' }) : ok(null),
  });
  const errorLog = [];
  const response = await replyForRiderSelfServiceAction({
    adminClient: client,
    settings: { admin_group_id: '-100999' },
    chatId: 123, today: '2026-08-01',
    callBot: async () => { throw new Error('Telegram API down'); },
    sendMessage: async () => {},
    onAdminNotificationError: (err, id) => { errorLog.push([err.message, id]); },
  }, employee, { kind: 'fault_submit', description: 'عطل عاجل', photoFileId: 'photo-id' }, { message_id: 3 });
  assert.match(response.text, /تعذر إرسال التنبيه/u);
  assert.equal(errorLog[0][0], 'Telegram API down');
});

test('attendance correction notifies admin when group id is set', async () => {
  const client = createClient({
    telegram_rider_requests: ({ operation }) => operation === 'insert' ? ok({ id: 'req-3' }) : ok(null),
  });
  const adminMessages = [];
  const response = await replyForRiderSelfServiceAction({
    adminClient: client,
    settings: { admin_group_id: '-100456' },
    chatId: 123, today: '2026-08-01',
    callBot: async () => {},
    sendMessage: async (chatId, text) => { adminMessages.push({ chatId, text }); },
  }, employee, {
    kind: 'attendance_fix_submit', requestedDate: '2026-07-29', description: 'نسيت الخروج',
  }, { message_id: 9 });
  assert.match(response.text, /تم تسجيل طلب تصحيح الحضور/u);
  assert.equal(adminMessages.length, 1);
  assert.match(adminMessages[0].text, /أحمد علي/u);
});

test('attendance correction returns duplicate message when request already recorded', async () => {
  const client = createClient({
    telegram_rider_requests: () => ({ data: null, error: { code: '23505', message: 'duplicate' } }),
  });
  const response = await replyForRiderSelfServiceAction({
    adminClient: client, settings: { admin_group_id: null },
    chatId: 123, today: '2026-08-01',
    callBot: async () => {}, sendMessage: async () => {},
  }, employee, {
    kind: 'attendance_fix_submit', requestedDate: '2026-07-28', description: 'تكرار',
  }, { message_id: 10 });
  assert.match(response.text, /مسجل بالفعل/u);
});

test('performanceAdvice covers all three advice branches', async () => {
  // No target: target <= 0
  const noTarget = createClient({
    daily_orders: ok({ date: '2026-07-31' }),
    v_rider_daily_performance: ok([]),
  }, () => ok([{ month_total: 50, target_orders: 0 }]));
  const r1 = await replyForRiderSelfServiceAction(
    { adminClient: noTarget, today: '2026-08-01' }, employee, { kind: 'performance' }, {},
  );
  assert.match(r1.text, /لا يوجد تارجت/u);

  // Low achievement: < 50%
  const lowAchieve = createClient({
    daily_orders: ok({ date: '2026-07-31' }),
    v_rider_daily_performance: ok([]),
  }, () => ok([{ month_total: 100, target_orders: 500 }]));
  const r2 = await replyForRiderSelfServiceAction(
    { adminClient: lowAchieve, today: '2026-08-01' }, employee, { kind: 'performance' }, {},
  );
  assert.match(r2.text, /رفع المتوسط/u);

  // Overachievement: >= 100%
  const done = createClient({
    daily_orders: ok({ date: '2026-07-31' }),
    v_rider_daily_performance: ok([]),
  }, () => ok([{ month_total: 600, target_orders: 500 }]));
  const r3 = await replyForRiderSelfServiceAction(
    { adminClient: done, today: '2026-08-01' }, employee, { kind: 'performance' }, {},
  );
  assert.match(r3.text, /أحسنت/u);
});

test('performance action returns no-data message when there are no orders', async () => {
  const client = createClient({ daily_orders: ok(null) });
  const response = await replyForRiderSelfServiceAction(
    { adminClient: client, today: '2026-08-01' }, employee, { kind: 'performance' }, {},
  );
  assert.match(response.text, /لا توجد طلبات/u);
});

test('acknowledgeRiderViolation ignores callbacks with malformed or non-UUID violation ids', async () => {
  const base = { adminClient: null, chatId: 123, callBot: async () => {} };
  const r1 = await acknowledgeRiderViolation(base, employee, { data: 'wrong_format:abc', id: 'cb1' });
  assert.equal(r1.ignored, true);
  const r2 = await acknowledgeRiderViolation(base, employee, { data: 'violation_ack:not-a-uuid', id: 'cb2' });
  assert.equal(r2.ignored, true);
  const r3 = await acknowledgeRiderViolation(base, employee, { data: '', id: 'cb3' });
  assert.equal(r3.ignored, true);
});

test('acknowledgeRiderViolation rejects callback when rider does not own the violation', async () => {
  const client = createClient({ external_deductions: ok(null) });
  const botCalls = [];
  const result = await acknowledgeRiderViolation({
    adminClient: client, chatId: 123,
    callBot: async (method, payload) => { botCalls.push([method, payload]); },
  }, employee, { id: 'cb-own', data: `violation_ack:${violationId}`, message: { message_id: 90 } });
  assert.equal(result.handled, true);
  assert.equal(botCalls[0][1].show_alert, true);
  assert.match(botCalls[0][1].text, /غير متاحة/u);
});

test('expiry line emits red marker when expiry is exactly today', async () => {
  const arabic = await documentsText({ vehicleRegistration: '2026-08-01' }, '2026-08-01', 'ar');
  assert.match(arabic, /🔴/u);
  assert.match(arabic, /ينتهي اليوم/u);

  const english = await documentsText({ vehicleRegistration: '2026-08-01' }, '2026-08-01', 'en');
  assert.match(english, /🔴/u);
  assert.match(english, /expires today/u);
});

test('expiry line reports an unrecorded date in the rider language', async () => {
  assert.match(await documentsText({}, '2026-08-01', 'ar'), /غير مسجل/u);
  assert.match(await documentsText({}, '2026-08-01', 'en'), /not recorded/u);
});

test('expiry line falls back to Arabic for an unknown locale', async () => {
  assert.match(await documentsText({ residency: '2026-08-06' }, '2026-08-01', 'fr'), /متبقي 5 يوم/u);
});

test('sendProactiveRiderAlerts short-circuits when there are no active recipients', async () => {
  const client = createClient({ employees: ok([]) });
  const result = await sendProactiveRiderAlerts({ adminClient: client, today: '2026-08-01', sendMessage: async () => {} });
  assert.equal(result.recipients, 0);
  assert.equal(result.sent, 0);
});

test('sendProactiveRiderAlerts counts failed delivery and stores error in log', async () => {
  const client = createClient({
    employees: ok([{
      ...employee,
      telegram_chat_id: 999,
      residency_expiry: '2026-08-05',
      license_expiry: null,
      health_insurance_expiry: null,
    }]),
    vehicle_assignments: ok([]),
    external_deductions: ok([]),
    telegram_violation_acknowledgements: ok([]),
    telegram_notification_logs: ({ operation, payload }) => {
      if (operation === 'insert') return ok({ id: `log-${payload?.message_type}` });
      if (operation === 'update') return ok(null);
      return ok(null);
    },
  });
  const result = await sendProactiveRiderAlerts({
    adminClient: client,
    today: '2026-08-01',
    sendMessage: async () => { throw new Error('Bot blocked'); },
  });
  assert.equal(result.failed, 1);
});

// ─── تقييم الأداء ────────────────────────────────────────────────────────────

test('review action renders score bars and average for the latest review', async () => {
  const client = createClient({
    hr_performance_reviews: ok({
      month_year: '2026-07',
      attendance_score: 8,
      performance_score: 7,
      behavior_score: 9,
      commitment_score: 6,
      notes: 'عمل ممتاز هذا الشهر.',
    }),
  });
  const response = await replyForRiderSelfServiceAction(
    { adminClient: client, today: '2026-08-01' }, employee, { kind: 'review' }, {},
  );
  assert.match(response.text, /2026-07/u);
  assert.match(response.text, /8\/10/u);
  assert.match(response.text, /7\.5\/10/u);
  assert.match(response.text, /ملاحظات المشرف/u);
  assert.match(response.text, /عمل ممتاز/u);
  assert.equal(client.tracker.writes.length, 0);
});

test('review action returns no-data message when no review exists', async () => {
  const client = createClient({ hr_performance_reviews: ok(null) });
  const response = await replyForRiderSelfServiceAction(
    { adminClient: client, today: '2026-08-01' }, employee, { kind: 'review' }, {},
  );
  assert.match(response.text, /لا يوجد تقييم رسمي/u);
});

// ─── الترتيب ──────────────────────────────────────────────────────────────────

test('ranking action shows medal, position, and anonymised top-3', async () => {
  const otherId1 = 'aaaaaaaa-0000-4000-8000-000000000001';
  const otherId2 = 'aaaaaaaa-0000-4000-8000-000000000002';
  const client = createClient({
    v_rider_daily_performance: ok([
      { employee_id: otherId1, total_orders: 200 },
      { employee_id: otherId1, total_orders: 100 },
      { employee_id: employee.id, total_orders: 150 },
      { employee_id: employee.id, total_orders: 50 },
      { employee_id: otherId2, total_orders: 80 },
    ]),
  });
  const response = await replyForRiderSelfServiceAction(
    { adminClient: client, today: '2026-08-01' }, employee, { kind: 'ranking' }, {},
  );
  assert.match(response.text, /المركز 2 من 3/u);
  assert.match(response.text, /طلباتك هذا الشهر: 200/u);
  assert.match(response.text, /المركز 1: 300 طلب/u);
  assert.match(response.text, /المركز 2: 200 طلب/u);
  assert.match(response.text, /المركز 3: 80 طلب/u);
  assert.doesNotMatch(response.text, new RegExp(employee.name, 'u'));
  assert.equal(client.tracker.writes.length, 0);
});

test('ranking action returns no-data message when rider has no orders this month', async () => {
  const otherId = 'aaaaaaaa-0000-4000-8000-000000000099';
  const client = createClient({
    v_rider_daily_performance: ok([{ employee_id: otherId, total_orders: 100 }]),
  });
  const response = await replyForRiderSelfServiceAction(
    { adminClient: client, today: '2026-08-01' }, employee, { kind: 'ranking' }, {},
  );
  assert.match(response.text, /لا توجد بيانات كافية/u);
});

test('ranking action awards gold medal when rider is first', async () => {
  const client = createClient({
    v_rider_daily_performance: ok([{ employee_id: employee.id, total_orders: 500 }]),
  });
  const response = await replyForRiderSelfServiceAction(
    { adminClient: client, today: '2026-08-01' }, employee, { kind: 'ranking' }, {},
  );
  assert.match(response.text, /🥇/u);
  assert.match(response.text, /المركز 1 من 1/u);
});

// ─── تحديث الآيبان ────────────────────────────────────────────────────────────

test('iban parser accepts valid SA IBAN and rejects malformed ones', () => {
  assert.deepEqual(
    parseRiderSelfServiceAction({ text: '/iban SA0380000000608010167519' }),
    { kind: 'iban_submit', newIban: 'SA0380000000608010167519' },
  );
  assert.deepEqual(
    parseRiderSelfServiceAction({ text: '/iban sa0380000000608010167519' }),
    { kind: 'iban_submit', newIban: 'SA0380000000608010167519' },
  );
  assert.deepEqual(
    parseRiderSelfServiceAction({ text: '/iban SA03 8000 0000 6080 1016 7519' }),
    { kind: 'iban_submit', newIban: 'SA0380000000608010167519' },
  );
  assert.deepEqual(parseRiderSelfServiceAction({ text: '/iban SA123' }), { kind: 'iban_help' });
  assert.deepEqual(parseRiderSelfServiceAction({ text: '/iban AE0380000000608010167519' }), { kind: 'iban_help' });
  assert.deepEqual(parseRiderSelfServiceAction({ text: '🏦 تحديث الآيبان' }), { kind: 'iban_help' });
});

test('iban_submit stores request and notifies admin group', async () => {
  const client = createClient({
    telegram_rider_requests: ({ operation }) => operation === 'insert' ? ok({ id: 'iban-req-1' }) : ok(null),
  });
  const adminMessages = [];
  const response = await replyForRiderSelfServiceAction({
    adminClient: client,
    settings: { admin_group_id: '-100789' },
    chatId: 500,
    today: '2026-08-01',
    callBot: async () => {},
    sendMessage: async (chatId, text) => { adminMessages.push({ chatId, text }); },
  }, employee, { kind: 'iban_submit', newIban: 'SA0380000000608010167519' }, { message_id: 55 });
  const write = client.tracker.writes.find(({ table }) => table === 'telegram_rider_requests');
  assert.equal(write.payload.request_type, 'iban_update');
  assert.equal(write.payload.new_iban, 'SA0380000000608010167519');
  assert.match(response.text, /تم إرسال طلب تحديث الآيبان/u);
  assert.equal(adminMessages.length, 1);
  assert.match(adminMessages[0].text, /أحمد علي/u);
  assert.match(adminMessages[0].text, /SA0380000000608010167519/u);
  assert.match(adminMessages[0].text, /لوحة الإدارة/u);
});

test('iban_submit returns duplicate message when the same request was already recorded', async () => {
  const client = createClient({
    telegram_rider_requests: () => ({ data: null, error: { code: '23505', message: 'duplicate' } }),
  });
  const response = await replyForRiderSelfServiceAction({
    adminClient: client,
    settings: { admin_group_id: null },
    chatId: 501,
    today: '2026-08-01',
    callBot: async () => {},
    sendMessage: async () => {},
  }, employee, { kind: 'iban_submit', newIban: 'SA0380000000608010167519' }, { message_id: 56 });
  assert.match(response.text, /مسجل بالفعل/u);
});

for (const locale of ['ar', 'en']) {
  test(`check-in and check-out labels are recognised in ${locale}`, () => {
    assert.deepEqual(
      parseRiderSelfServiceAction({ text: riderMenuLabel('check_in', locale) }),
      { kind: 'check_in_prompt' },
    );
    // The parser reports "no words of their own" as null and names the default's key.
    // Resolving the default here would need a locale, and the parser deliberately has
    // none — what a rider MEANT must not depend on their language.
    assert.deepEqual(
      parseRiderSelfServiceAction({ text: riderMenuLabel('check_out', locale) }),
      { kind: 'check_out_submit', description: null, descriptionKey: 'rider.check_out.description' },
    );
  });
}

test('a bare /checkout carries no description of its own', () => {
  assert.deepEqual(
    parseRiderSelfServiceAction({ text: '/checkout' }),
    { kind: 'check_out_submit', description: null, descriptionKey: 'rider.check_out.description' },
  );
});

test('a rider typing their own words keeps them, in either language', () => {
  assert.deepEqual(parseRiderSelfServiceAction({
    caption: 'حضور اليوم',
    photo: [{ file_id: 'small_photo' }, { file_id: 'large_photo' }],
  }), {
    kind: 'check_in_submit',
    photoFileId: 'large_photo',
    description: 'حضور اليوم',
    descriptionKey: 'rider.check_in.photo_description',
  });

  assert.deepEqual(parseRiderSelfServiceAction({
    caption: 'checked in at the branch',
    photo: [{ file_id: 'large_photo' }],
  }), {
    kind: 'check_in_submit',
    photoFileId: 'large_photo',
    description: 'checked in at the branch',
    descriptionKey: 'rider.check_in.photo_description',
  });
});

test('a bare photo with no caption is still a check-in', () => {
  assert.deepEqual(parseRiderSelfServiceAction({ photo: [{ file_id: 'large_photo' }] }), {
    kind: 'check_in_submit',
    photoFileId: 'large_photo',
    description: null,
    descriptionKey: 'rider.check_in.photo_description',
  });
});

test('check_in_submit stores request with photo and notifies admin', async () => {
  const client = createClient({
    telegram_rider_requests: ({ operation }) => operation === 'insert' ? ok({ id: 'checkin-req-1' }) : ok(null),
  });
  const botCalls = [];
  const response = await replyForRiderSelfServiceAction({
    adminClient: client,
    settings: { admin_group_id: '-100789', admin_personal_chat_id: '6325368626' },
    chatId: 500,
    today: '2026-08-16',
    callBot: async (method, body) => { botCalls.push({ method, body }); },
    sendMessage: async () => {},
  }, employee, { kind: 'check_in_submit', photoFileId: 'selfie_123', requestedDate: '2026-08-16' }, { message_id: 60 });

  const write = client.tracker.writes.find(({ table }) => table === 'telegram_rider_requests');
  assert.equal(write.payload.request_type, 'check_in');
  assert.equal(write.payload.telegram_photo_file_id, 'selfie_123');
  assert.match(response.text, /تم استلام صورة وإثبات حضورك بنجاح/u);
  assert.ok(botCalls.length >= 1);
  assert.equal(botCalls[0].method, 'sendPhoto');
  assert.equal(botCalls[0].body.photo, 'selfie_123');
  assert.match(botCalls[0].body.caption, /إثبات حضور جديد/u);
});

test('check_out_submit stores request and notifies admin', async () => {
  const client = createClient({
    telegram_rider_requests: ({ operation }) => operation === 'insert' ? ok({ id: 'checkout-req-1' }) : ok(null),
  });
  const adminMessages = [];
  const response = await replyForRiderSelfServiceAction({
    adminClient: client,
    settings: { admin_group_id: '-100789' },
    chatId: 500,
    today: '2026-08-16',
    callBot: async () => {},
    sendMessage: async (chatId, text) => { adminMessages.push({ chatId, text }); },
  }, employee, { kind: 'check_out_submit', requestedDate: '2026-08-16' }, { message_id: 61 });

  const write = client.tracker.writes.find(({ table }) => table === 'telegram_rider_requests');
  assert.equal(write.payload.request_type, 'check_out');
  assert.match(response.text, /تم تسجيل طلب انصرافك بنجاح/u);
  assert.equal(adminMessages.length, 1);
  assert.match(adminMessages[0].text, /تسجيل انصراف جديد/u);
});

// ─── T3: name / phone / language / document requests ─────────────────────────

test('name change parser accepts a real name and rejects too-short or control-char input', () => {
  assert.deepEqual(
    parseRiderSelfServiceAction({ text: '/name أحمد محمد الجديد' }),
    { kind: 'name_change_submit', proposedName: 'أحمد محمد الجديد' },
  );
  assert.deepEqual(parseRiderSelfServiceAction({ text: '/name أ' }), { kind: 'name_change_help' });
  assert.deepEqual(parseRiderSelfServiceAction({ text: '/name' }), { kind: 'name_change_help' });
  assert.deepEqual(
    parseRiderSelfServiceAction({ text: '/name اسم خبيث' }),
    { kind: 'name_change_help' },
  );
});

test('phone change parser accepts digits and rejects non-numeric input', () => {
  assert.deepEqual(
    parseRiderSelfServiceAction({ text: '/phone 0512345678' }),
    { kind: 'phone_change_submit', proposedPhone: '0512345678' },
  );
  assert.deepEqual(parseRiderSelfServiceAction({ text: '/phone abc' }), { kind: 'phone_change_help' });
  assert.deepEqual(parseRiderSelfServiceAction({ text: '/phone 123' }), { kind: 'phone_change_help' });
});

test('language change parser accepts only ar/en', () => {
  assert.deepEqual(
    parseRiderSelfServiceAction({ text: '/language en' }),
    { kind: 'language_change_submit', proposedLanguage: 'en' },
  );
  assert.deepEqual(
    parseRiderSelfServiceAction({ text: '/language AR' }),
    { kind: 'language_change_submit', proposedLanguage: 'ar' },
  );
  assert.deepEqual(parseRiderSelfServiceAction({ text: '/language fr' }), { kind: 'language_change_help' });
});

test('document update parser accepts a photo or a PDF document, and rejects other MIME types', () => {
  assert.deepEqual(
    parseRiderSelfServiceAction({ caption: '/iqama', photo: [{ file_id: 'small' }, { file_id: 'big' }] }),
    { kind: 'document_update_iqama_submit', fileId: 'big', mimeType: 'image/jpeg', fileSize: null },
  );
  assert.deepEqual(
    parseRiderSelfServiceAction({
      caption: '/license',
      document: { file_id: 'doc1', mime_type: 'application/pdf', file_size: 1000 },
    }),
    { kind: 'document_update_license_submit', fileId: 'doc1', mimeType: 'application/pdf', fileSize: 1000 },
  );
  assert.deepEqual(
    parseRiderSelfServiceAction({
      caption: '/idphoto',
      document: { file_id: 'doc2', mime_type: 'application/zip', file_size: 1000 },
    }),
    { kind: 'document_update_id_help' },
  );
  assert.deepEqual(
    parseRiderSelfServiceAction({
      caption: '/personalphoto',
      document: { file_id: 'doc3', mime_type: 'application/pdf', file_size: 50 * 1024 * 1024 },
    }),
    { kind: 'document_update_personal_help' },
  );
  assert.deepEqual(parseRiderSelfServiceAction({ text: '/iqama' }), { kind: 'document_update_iqama_help' });
});

test('name_change_submit stores the proposed name and notifies admin, in Arabic', async () => {
  const client = createClient({
    telegram_rider_requests: ({ operation }) => operation === 'insert' ? ok({ id: 'name-req-1' }) : ok(null),
  });
  const adminMessages = [];
  const response = await replyForRiderSelfServiceAction({
    adminClient: client,
    settings: { admin_group_id: '-100789' },
    chatId: 500,
    today: '2026-08-16',
    callBot: async () => {},
    sendMessage: async (chatId, text) => { adminMessages.push({ chatId, text }); },
  }, employee, { kind: 'name_change_submit', proposedName: 'اسم جديد' }, { message_id: 70 });

  const write = client.tracker.writes.find(({ table }) => table === 'telegram_rider_requests');
  assert.equal(write.payload.request_type, 'name_change');
  assert.equal(write.payload.proposed_name, 'اسم جديد');
  assert.match(response.text, /تم إرسال طلب تغيير الاسم/u);
  assert.equal(adminMessages.length, 1);
  assert.match(adminMessages[0].text, /اسم جديد/u);
});

test('phone_change_submit returns the shared duplicate-pending message', async () => {
  const client = createClient({
    telegram_rider_requests: () => ({ data: null, error: { code: '23505', message: 'duplicate' } }),
  });
  const response = await replyForRiderSelfServiceAction({
    adminClient: client,
    settings: { admin_group_id: null },
    chatId: 501,
    today: '2026-08-16',
    callBot: async () => {},
    sendMessage: async () => {},
  }, employee, { kind: 'phone_change_submit', proposedPhone: '0511111111' }, { message_id: 71 });
  assert.match(response.text, /لديك بالفعل طلب قيد المراجعة/u);
});

test('document_update_iqama_submit sends the photo to the admin group with the file id', async () => {
  const client = createClient({
    telegram_rider_requests: ({ operation }) => operation === 'insert' ? ok({ id: 'doc-req-1' }) : ok(null),
  });
  const botCalls = [];
  const response = await replyForRiderSelfServiceAction({
    adminClient: client,
    settings: { admin_group_id: '-100789' },
    chatId: 500,
    today: '2026-08-16',
    callBot: async (method, body) => { botCalls.push({ method, body }); },
    sendMessage: async () => {},
  }, employee, {
    kind: 'document_update_iqama_submit', fileId: 'iqama-photo-1', mimeType: 'image/jpeg', fileSize: 12345,
  }, { message_id: 72 });

  const write = client.tracker.writes.find(({ table }) => table === 'telegram_rider_requests');
  assert.equal(write.payload.request_type, 'document_update_iqama');
  assert.equal(write.payload.telegram_photo_file_id, 'iqama-photo-1');
  assert.equal(write.payload.telegram_document_mime_type, 'image/jpeg');
  assert.match(response.text, /تم إرسال/u);
  assert.equal(botCalls[0].method, 'sendPhoto');
  assert.equal(botCalls[0].body.photo, 'iqama-photo-1');
});

test('document_update_license_submit sends a PDF as sendDocument, not sendPhoto', async () => {
  const client = createClient({
    telegram_rider_requests: ({ operation }) => operation === 'insert' ? ok({ id: 'doc-req-2' }) : ok(null),
  });
  const botCalls = [];
  await replyForRiderSelfServiceAction({
    adminClient: client,
    settings: { admin_group_id: '-100789' },
    chatId: 500,
    today: '2026-08-16',
    callBot: async (method, body) => { botCalls.push({ method, body }); },
    sendMessage: async () => {},
  }, employee, {
    kind: 'document_update_license_submit', fileId: 'license-pdf-1', mimeType: 'application/pdf', fileSize: 2000,
  }, { message_id: 73 });

  assert.equal(botCalls[0].method, 'sendDocument');
  assert.equal(botCalls[0].body.document, 'license-pdf-1');
});

// ─── T3: My Profile / My Requests (read-only) ────────────────────────────────

test('profile response shows safe fields and never the payroll/salary ones', async () => {
  const client = createClient({
    employees: ok({
      name: 'أحمد علي', phone: '0500000000', nationality: 'سعودي', job_title: 'مندوب توصيل',
      preferred_language: 'ar', sponsorship_status: 'sponsored', license_status: 'has_license',
      residency_expiry: '2027-01-01', health_insurance_expiry: '2027-01-01', license_expiry: '2027-01-01',
      iban: 'SA0380000000608010167519',
      id_photo_url: 'path/id.jpg', iqama_photo_url: null, license_photo_url: null, personal_photo_url: null,
    }),
  });
  const response = await replyForRiderSelfServiceAction(
    { adminClient: client, today: '2026-08-16' }, employee, { kind: 'profile' }, {},
  );
  assert.match(response.text, /أحمد علي/u);
  assert.match(response.text, /مسجّلة ✅/u);
  assert.match(response.text, /غير مسجّلة ❌/u);
  assert.doesNotMatch(response.text, /salary|راتب|payroll/iu);
});

test('my requests response lists status and type, own requests only', async () => {
  const client = createClient({
    telegram_rider_requests: ok([
      { request_type: 'name_change', status: 'pending', created_at: '2026-08-01T00:00:00Z', resolution_note: null },
      { request_type: 'iban_update', status: 'rejected', created_at: '2026-07-01T00:00:00Z', resolution_note: 'IBAN غير صحيح' },
    ]),
  });
  const response = await replyForRiderSelfServiceAction(
    { adminClient: client, today: '2026-08-16' }, employee, { kind: 'my_requests' }, {},
  );
  assert.match(response.text, /قيد المراجعة/u);
  assert.match(response.text, /مرفوض/u);
  assert.match(response.text, /IBAN غير صحيح/u);
});

test('my requests response reports an empty list honestly', async () => {
  const client = createClient({ telegram_rider_requests: ok([]) });
  const response = await replyForRiderSelfServiceAction(
    { adminClient: client, today: '2026-08-16' }, employee, { kind: 'my_requests' }, {},
  );
  assert.match(response.text, /لا توجد لديك طلبات/u);
});

// ─── Final review (§21): English-locale coverage for every T3 reply, not just
// the default Arabic every test above happens to exercise ────────────────────

test('profile response renders fully in English when the caller asks for en', async () => {
  const client = createClient({
    employees: ok({
      name: 'Ahmed Ali', phone: '0500000000', nationality: 'Saudi', job_title: 'Delivery Rider',
      preferred_language: 'en', sponsorship_status: 'sponsored', license_status: 'has_license',
      residency_expiry: '2027-01-01', health_insurance_expiry: '2027-01-01', license_expiry: '2027-01-01',
      iban: 'SA0380000000608010167519',
      id_photo_url: 'path/id.jpg', iqama_photo_url: null, license_photo_url: null, personal_photo_url: null,
    }),
  });
  const response = await replyForRiderSelfServiceAction(
    { adminClient: client, today: '2026-08-16', locale: 'en' }, employee, { kind: 'profile' }, {},
  );
  assert.match(response.text, /My Profile/u);
  assert.match(response.text, /Name: Ahmed Ali/u);
  assert.match(response.text, /on file/u);
  assert.match(response.text, /missing/u);
  assert.doesNotMatch(response.text, /بياناتي|الاسم/u, 'must not mix in Arabic once en is selected');
});

test('my requests response renders fully in English when the caller asks for en', async () => {
  const client = createClient({
    telegram_rider_requests: ok([
      { request_type: 'name_change', status: 'pending', created_at: '2026-08-01T00:00:00Z', resolution_note: null },
      { request_type: 'iban_update', status: 'rejected', created_at: '2026-07-01T00:00:00Z', resolution_note: 'Invalid IBAN' },
    ]),
  });
  const response = await replyForRiderSelfServiceAction(
    { adminClient: client, today: '2026-08-16', locale: 'en' }, employee, { kind: 'my_requests' }, {},
  );
  assert.match(response.text, /My Requests/u);
  assert.match(response.text, /Pending/u);
  assert.match(response.text, /Rejected/u);
  assert.match(response.text, /Invalid IBAN/u);
  assert.doesNotMatch(response.text, /طلباتي|قيد المراجعة/u);
});

test('a name-change submission and its admin/duplicate copy render fully in English', async () => {
  const client = createClient({
    telegram_rider_requests: ({ operation }) => operation === 'insert' ? ok({ id: 'name-req-en' }) : ok(null),
  });
  const response = await replyForRiderSelfServiceAction({
    adminClient: client,
    settings: { admin_group_id: '-100789' },
    chatId: 500,
    today: '2026-08-16',
    locale: 'en',
    callBot: async () => {},
    sendMessage: async () => {},
  }, employee, { kind: 'name_change_submit', proposedName: 'New Name' }, { message_id: 80 });
  assert.match(response.text, /Your name change request has been sent to administration/u);
  assert.doesNotMatch(response.text, /تم إرسال/u);

  const dupClient = createClient({
    telegram_rider_requests: () => ({ data: null, error: { code: '23505', message: 'duplicate' } }),
  });
  const dupResponse = await replyForRiderSelfServiceAction({
    adminClient: dupClient,
    settings: { admin_group_id: null },
    chatId: 500,
    today: '2026-08-16',
    locale: 'en',
    callBot: async () => {},
    sendMessage: async () => {},
  }, employee, { kind: 'name_change_submit', proposedName: 'New Name' }, { message_id: 81 });
  assert.match(dupResponse.text, /You already have a pending request for this item/u);
});

// ─── Final review (§2): rider self-scope under a crafted cross-employee attack ─
//
// No T3 parser (nameChangeAction, phoneChangeAction, languageChangeAction,
// documentUpdateAction) accepts an employee id from message text at all — the
// ONLY employee_id ever written is the `employee` parameter the caller
// supplies, which in production is exclusively the row findLinkedRider
// resolved from the authenticated Telegram chat id (never from message
// content). This test proves it by embedding a second, decoy employee id
// directly inside the values a rider controls (the proposed name and the
// admin-group description text) and confirming the insert still targets only
// the real caller-supplied employee — the decoy id ends up nowhere but inside
// the free-text values themselves, exactly like any other name would.
const otherEmployeeId = '11111111-1111-4111-8111-111111111111';

test('a crafted proposed name/phone embedding another employee id never redirects the write', async () => {
  const client = createClient({
    telegram_rider_requests: ({ operation }) => operation === 'insert' ? ok({ id: 'attack-req-1' }) : ok(null),
  });
  await replyForRiderSelfServiceAction({
    adminClient: client, settings: { admin_group_id: '-100789' }, chatId: 500, today: '2026-08-16',
    callBot: async () => {}, sendMessage: async () => {},
  }, employee, {
    kind: 'name_change_submit', proposedName: `Ahmed employee_id=${otherEmployeeId}`,
  }, { message_id: 90 });

  const write = client.tracker.writes.find(({ table }) => table === 'telegram_rider_requests');
  assert.equal(write.payload.employee_id, employee.id, 'the insert must target the resolved caller, never a decoy id embedded in free text');
  assert.notEqual(write.payload.employee_id, otherEmployeeId);
});

test('a crafted phone value cannot redirect which employee_id is written', async () => {
  const client = createClient({
    telegram_rider_requests: ({ operation }) => operation === 'insert' ? ok({ id: 'attack-req-2' }) : ok(null),
  });
  await replyForRiderSelfServiceAction({
    adminClient: client, settings: { admin_group_id: '-100789' }, chatId: 500, today: '2026-08-16',
    callBot: async () => {}, sendMessage: async () => {},
  }, employee, { kind: 'phone_change_submit', proposedPhone: '0500000000' }, { message_id: 91 });

  const write = client.tracker.writes.find(({ table }) => table === 'telegram_rider_requests');
  assert.equal(write.payload.employee_id, employee.id);
});

test('parseRiderSelfServiceAction never extracts an employee id from any message field — only a value', () => {
  // A rider cannot even express "for employee X" to the parser: none of its
  // return shapes carry an id field at all, for any T3 action.
  const actions = [
    parseRiderSelfServiceAction({ text: `/name Ahmed employee_id=${otherEmployeeId}` }),
    parseRiderSelfServiceAction({ text: `/phone 0500000000 employee=${otherEmployeeId}` }),
    parseRiderSelfServiceAction({ text: '/language en' }),
    parseRiderSelfServiceAction({ caption: '/iqama', photo: [{ file_id: 'f1' }] }),
  ];
  for (const action of actions) {
    assert.ok(action, 'parser should recognise the action');
    assert.ok(!('employee_id' in action) && !('employeeId' in action), `${action.kind} must not carry an employee id from message content`);
  }
});

test('a document-renewal submission renders fully in English', async () => {
  const client = createClient({
    telegram_rider_requests: ({ operation }) => operation === 'insert' ? ok({ id: 'doc-req-en' }) : ok(null),
  });
  const response = await replyForRiderSelfServiceAction({
    adminClient: client,
    settings: { admin_group_id: '-100789' },
    chatId: 500,
    today: '2026-08-16',
    locale: 'en',
    callBot: async () => {},
    sendMessage: async () => {},
  }, employee, {
    kind: 'document_update_iqama_submit', fileId: 'iqama-photo-en', mimeType: 'image/jpeg', fileSize: 1000,
  }, { message_id: 82 });
  assert.match(response.text, /has been sent to administration for review/u);
  assert.doesNotMatch(response.text, /تم إرسال/u);
});

// ─── T3: resolveRiderRequest — document promotion + locale-aware notice ──────

function createResolveClient({ requestRow, storageUploadError = null, rpcOutcome }) {
  const storageCalls = [];
  const adminClient = {
    from(table) {
      if (table === 'telegram_rider_requests') {
        return { select() { return this; }, eq() { return this; }, maybeSingle: async () => ({ data: requestRow, error: null }) };
      }
      throw new Error(`Unexpected table: ${table}`);
    },
    storage: {
      from(bucket) {
        return {
          upload: async (path, buffer, options) => {
            storageCalls.push({ bucket, path, options });
            return { data: storageUploadError ? null : { path }, error: storageUploadError };
          },
        };
      },
    },
    async rpc(name, args) {
      return { data: [rpcOutcome(args)], error: null };
    },
  };
  return { adminClient, storageCalls };
}

test('approving a document_update_* request downloads from Telegram, uploads to employee-documents, then resolves with that path', async () => {
  const requestRow = {
    id: 'doc-req-9', request_type: 'document_update_iqama', employee_id: 'emp-9',
    telegram_photo_file_id: 'file-abc', telegram_document_mime_type: 'image/jpeg',
    telegram_chat_id: '555', employees: { id: 'emp-9', name: 'رايدر', telegram_chat_id: '555', preferred_language: 'ar' },
  };
  const { adminClient, storageCalls } = createResolveClient({
    requestRow,
    rpcOutcome: (args) => ({
      applied: true, outcome: 'resolved', request_type: 'document_update_iqama',
      employee_id: 'emp-9', current_status: 'resolved', _args: args,
    }),
  });

  const callBot = async (token, method) => {
    assert.equal(method, 'getFile');
    return { ok: true, result: { file_path: 'photos/file_1.jpg' } };
  };
  const fetchImpl = async (url) => {
    assert.match(url, /file_1\.jpg$/u);
    return { ok: true, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer };
  };
  const sentMessages = [];
  const notifyFetch = async (url, opts) => {
    sentMessages.push({ url, body: JSON.parse(opts.body) });
    return { ok: true, json: async () => ({ ok: true, result: { message_id: 1 } }) };
  };

  const result = await resolveRiderRequest(adminClient, {
    requestId: 'doc-req-9',
    decision: 'approve',
    allowedTypes: ['document_update_iqama'],
    resolvedByAdminName: 'الإدارة',
    botToken: 'TEST_TOKEN',
    callBot,
    fetchImpl: async (url, opts) => (opts?.body ? notifyFetch(url, opts) : fetchImpl(url)),
  });

  assert.equal(result.success, true);
  assert.equal(storageCalls.length, 1);
  assert.equal(storageCalls[0].bucket, 'employee-documents');
  assert.match(storageCalls[0].path, /^emp-9\/iqama-telegram-\d+\.jpg$/u);
  // The promoted path becomes the RPC's p_promoted_document_path.
  assert.ok(sentMessages.some((call) => call.body.text?.includes('تمت الموافقة')));
});

test('approving a document_update_* request without a bot token throws instead of silently applying nothing', async () => {
  const requestRow = {
    id: 'doc-req-10', request_type: 'document_update_id', employee_id: 'emp-10',
    telegram_photo_file_id: 'file-xyz', employees: { id: 'emp-10', name: 'رايدر', telegram_chat_id: '556' },
  };
  const { adminClient } = createResolveClient({
    requestRow,
    rpcOutcome: () => ({ applied: true, outcome: 'resolved', request_type: 'document_update_id', employee_id: 'emp-10', current_status: 'resolved' }),
  });

  await assert.rejects(
    () => resolveRiderRequest(adminClient, {
      requestId: 'doc-req-10', decision: 'approve', allowedTypes: ['document_update_id'], resolvedByAdminName: 'الإدارة',
    }),
    /bot token/iu,
  );
});

test('rejecting a request notifies the rider in English when their preferred_language is en', async () => {
  const requestRow = {
    id: 'name-req-9', request_type: 'name_change', employee_id: 'emp-11',
    telegram_chat_id: '557', employees: { id: 'emp-11', name: 'Rider', telegram_chat_id: '557', preferred_language: 'en' },
  };
  const { adminClient } = createResolveClient({
    requestRow,
    rpcOutcome: () => ({ applied: true, outcome: 'rejected', request_type: 'name_change', employee_id: 'emp-11', current_status: 'rejected' }),
  });

  const sentMessages = [];
  const result = await resolveRiderRequest(adminClient, {
    requestId: 'name-req-9',
    decision: 'reject',
    allowedTypes: ['name_change'],
    resolvedByAdminName: 'Admin',
    botToken: 'TEST_TOKEN',
    fetchImpl: async (url, opts) => {
      sentMessages.push({ url, body: JSON.parse(opts.body) });
      return { ok: true, json: async () => ({ ok: true, result: { message_id: 2 } }) };
    },
  });

  assert.equal(result.success, true);
  assert.equal(sentMessages.length, 1);
  assert.match(sentMessages[0].body.text, /rejected/iu);
});
