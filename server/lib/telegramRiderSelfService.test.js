import assert from 'node:assert/strict';
import test from 'node:test';
import {
  acknowledgeRiderViolation,
  parseRiderSelfServiceAction,
  replyForRiderSelfServiceAction,
  sendProactiveRiderAlerts,
  telegramRiderInternals,
} from './telegramRiderSelfService.js';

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

function createClient(resolvers, rpcResolver = () => ({ data: [], error: null })) {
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

test('expiry formatting distinguishes due soon, valid and already expired documents', () => {
  assert.match(telegramRiderInternals.expiryLine('الإقامة', '2026-08-06', '2026-08-01'), /متبقي 5 يوم/u);
  assert.match(telegramRiderInternals.expiryLine('الإقامة', '2026-07-31', '2026-08-01'), /انتهى منذ 1 يوم/u);
  assert.match(telegramRiderInternals.expiryLine('الإقامة', '2027-08-01', '2026-08-01'), /🟢/u);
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
