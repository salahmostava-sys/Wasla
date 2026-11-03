import assert from 'node:assert/strict';
import test from 'node:test';

import { parseRiderSelfServiceAction } from './telegram/rider/parse.js';
import { replyForRiderSelfServiceAction } from './telegram/rider/replies.js';
import { riderKeyboard, riderMenuLabel, RIDER_MENU_ACTIONS } from './telegram/core/riderMenu.js';
import { TELEGRAM_MESSAGES } from './telegram/core/i18n.js';

/**
 * Arabic and English for every rider flow.
 *
 * ── What these tests are actually checking ──────────────────────────────────
 *
 * Not "does the string match" — that would just restate the catalog. Each flow is run
 * twice against the SAME fake data and the two replies are compared, which pins three
 * properties that matter and that a single-locale test cannot see:
 *
 *   1. the reply changes with the locale (so the flow is localized at all);
 *   2. the FIGURES do not change with the locale (so a rider's numbers do not depend on
 *      their language — the failure mode the i18n layer exists to prevent);
 *   3. no catalog key leaks into the reply, in either language.
 *
 * A fourth property is checked once, globally: no rider reply mixes the two languages.
 */

const employee = {
  id: '8d3f7444-7e9c-4f11-87aa-d92726b2dede',
  name: 'Ahmed Ali',
  status: 'active',
  telegram_notifications_enabled: true,
};

const TODAY = '2026-08-01';

/** Arabic script, used to prove which language a reply is in. */
const ARABIC = /[؀-ۿ]/u;
/** A catalog key that survived into a message. `telegramT` returns the key on a miss. */
const CATALOG_KEY = /\brider\.[a-z_]+\.[a-z_]+/u;

function ok(data) {
  return { data, error: null };
}

/**
 * A Supabase-ish client whose tables are fixed responses.
 *
 * Deliberately identical for both locales in every test below: any difference between
 * the Arabic and English reply has to come from rendering, because the data cannot vary.
 */
function createClient(tables) {
  const builder = (table) => {
    const resolve = () => {
      const entry = tables[table];
      if (entry === undefined) return ok(null);
      return typeof entry === 'function' ? entry() : entry;
    };
    const chain = {
      select: () => chain,
      insert: () => chain,
      update: () => chain,
      eq: () => chain,
      is: () => chain,
      not: () => chain,
      in: () => chain,
      gte: () => chain,
      lte: () => chain,
      order: () => chain,
      limit: () => chain,
      maybeSingle: async () => resolve(),
      then: (onFulfilled, onRejected) => Promise.resolve(resolve()).then(onFulfilled, onRejected),
    };
    return chain;
  };
  return {
    from: (table) => builder(table),
    rpc: async (name) => (name === 'rider_daily_notification_rows'
      ? ok([{ month_total: 480, target_orders: 500 }])
      : ok(null)),
  };
}

/** Runs one action in one locale and returns the reply text. */
async function replyIn(locale, action, tables, message = {}) {
  const reply = await replyForRiderSelfServiceAction(
    {
      adminClient: createClient(tables),
      today: TODAY,
      locale,
      chatId: 123456789,
      settings: { admin_group_id: '-100789' },
      sendMessage: async () => {},
      callBot: async () => ({}),
    },
    employee,
    action,
    message,
  );
  return reply?.text ?? '';
}

/**
 * Every rider flow, with the fake rows it needs.
 *
 * `digits` is the figures the reply must contain regardless of language — that is the
 * property separating a localized reply from a re-queried one.
 */
const FLOWS = [
  {
    name: 'vehicle',
    action: { kind: 'vehicle' },
    tables: {
      vehicle_assignments: ok({
        vehicle_id: 'v-1',
        start_date: '2026-01-15',
        vehicles: {
          id: 'v-1',
          plate_number: 'ا ب ج 1234',
          plate_number_en: 'ABC-1234',
          brand: 'Toyota',
          model: 'Yaris',
          year: 2022,
          registration_expiry: '2026-09-01',
          insurance_expiry: '2026-08-20',
          authorization_expiry: '2027-01-01',
        },
      }),
      maintenance_logs: ok({
        maintenance_date: '2026-07-10', type: 'oil_change', status: 'done',
      }),
    },
    digits: ['ABC-1234', '15-01-2026', '10-07-2026'],
  },
  {
    name: 'vehicle with none assigned',
    action: { kind: 'vehicle' },
    tables: { vehicle_assignments: ok(null) },
    digits: [],
  },
  {
    name: 'attendance',
    action: { kind: 'attendance' },
    tables: {
      attendance: ok([
        { date: TODAY, status: 'present', check_in: '08:05', check_out: '17:10', late: false },
        { date: '2026-08-02', status: 'absent', check_in: null, check_out: null, late: false },
      ]),
    },
    digits: ['08:05', '17:10', '2026-08'],
  },
  {
    name: 'attendance with no record today',
    action: { kind: 'attendance' },
    tables: { attendance: ok([]) },
    digits: [],
  },
  {
    name: 'documents',
    action: { kind: 'documents' },
    tables: {
      employees: ok({
        residency_expiry: '2026-08-20',
        license_expiry: '2027-03-01',
        health_insurance_expiry: '2026-07-01',
      }),
      vehicle_assignments: ok(null),
    },
    digits: ['20-08-2026', '01-03-2027', '01-07-2026'],
  },
  {
    name: 'violations',
    action: { kind: 'violations' },
    tables: {
      external_deductions: ok([{
        id: '11111111-1111-4111-8111-111111111111',
        amount: 250,
        incident_date: '2026-07-15',
        approval_status: 'pending',
        note: 'speeding',
        created_at: '2026-07-15T10:00:00.000Z',
      }]),
      telegram_violation_acknowledgements: ok([]),
    },
    digits: ['250.00', '15-07-2026'],
  },
  {
    name: 'violations with none recorded',
    action: { kind: 'violations' },
    tables: { external_deductions: ok([]) },
    digits: [],
  },
  {
    name: 'performance',
    action: { kind: 'performance' },
    tables: {
      daily_orders: ok({ date: '2026-07-31' }),
      v_rider_daily_performance: ok([
        { date: '2026-07-31', total_orders: 30 },
        { date: '2026-07-30', total_orders: 24 },
      ]),
    },
    digits: ['96.0', '480', '500'],
  },
  {
    name: 'performance with no orders',
    action: { kind: 'performance' },
    tables: { daily_orders: ok(null) },
    digits: [],
  },
  {
    name: 'review',
    action: { kind: 'review' },
    tables: {
      hr_performance_reviews: ok({
        month_year: '2026-07',
        attendance_score: 9,
        performance_score: 8,
        behavior_score: 7,
        commitment_score: 10,
        notes: 'Reliable',
      }),
    },
    digits: ['2026-07', '9/10', '8.5'],
  },
  {
    name: 'review with none recorded',
    action: { kind: 'review' },
    tables: { hr_performance_reviews: ok(null) },
    digits: [],
  },
  {
    name: 'ranking',
    action: { kind: 'ranking' },
    tables: {
      v_rider_daily_performance: ok([
        { employee_id: employee.id, total_orders: 100 },
        { employee_id: 'other-1', total_orders: 200 },
        { employee_id: 'other-2', total_orders: 50 },
      ]),
    },
    digits: ['2026-08', '200', '100'],
  },
  {
    name: 'ranking with no data',
    action: { kind: 'ranking' },
    tables: { v_rider_daily_performance: ok([]) },
    digits: [],
  },
  { name: 'fault help', action: { kind: 'fault_help' }, tables: {}, digits: ['/fault'] },
  {
    name: 'attendance correction help',
    action: { kind: 'attendance_fix_help' },
    tables: {},
    digits: ['/attendance_fix', '2026-08-01'],
  },
  { name: 'iban help', action: { kind: 'iban_help' }, tables: {}, digits: ['/iban'] },
  { name: 'check-in prompt', action: { kind: 'check_in_prompt' }, tables: {}, digits: [] },
  {
    name: 'fault with no vehicle assigned',
    action: { kind: 'fault_submit', description: 'flat tyre', photoFileId: 'photo-1' },
    tables: { vehicle_assignments: ok(null) },
    digits: [],
  },
  {
    name: 'attendance correction for a future date',
    action: { kind: 'attendance_fix_submit', requestedDate: '2027-01-01', description: 'was present' },
    tables: {},
    digits: [],
  },
  {
    name: 'iban submission',
    action: { kind: 'iban_submit', newIban: 'SA1234567890123456789012' },
    tables: { telegram_rider_requests: ok({ id: 'req-iban-1' }) },
    digits: [],
  },
  {
    name: 'check-in submission',
    action: {
      kind: 'check_in_submit',
      photoFileId: 'photo-1',
      description: null,
      descriptionKey: 'rider.check_in.photo_description',
    },
    tables: { telegram_rider_requests: ok({ id: 'req-checkin-1' }) },
    digits: [],
  },
  {
    name: 'check-out submission',
    action: {
      kind: 'check_out_submit',
      description: null,
      descriptionKey: 'rider.check_out.description',
    },
    tables: { telegram_rider_requests: ok({ id: 'req-checkout-1' }) },
    digits: [],
  },
];

for (const flow of FLOWS) {
  test(`${flow.name} answers in Arabic`, async () => {
    const text = await replyIn('ar', flow.action, flow.tables);
    assert.notEqual(text, '', `${flow.name} produced no reply`);
    assert.match(text, ARABIC, `${flow.name} Arabic reply carried no Arabic`);
    assert.doesNotMatch(text, CATALOG_KEY, `${flow.name} leaked a catalog key: ${text}`);
  });

  test(`${flow.name} answers in English`, async () => {
    const text = await replyIn('en', flow.action, flow.tables);
    assert.notEqual(text, '', `${flow.name} produced no reply`);
    assert.doesNotMatch(text, CATALOG_KEY, `${flow.name} leaked a catalog key: ${text}`);
    // The reply must be genuinely English. Interpolated DATA may be Arabic — a plate
    // number, an operator note — so only the lines that carry no interpolated value are
    // required to be Arabic-free. Here the fixtures use Latin data throughout, so the
    // whole reply must be.
    assert.doesNotMatch(text, ARABIC, `${flow.name} English reply carried Arabic: ${text}`);
  });

  test(`${flow.name} keeps the same figures in both languages`, async () => {
    const arabic = await replyIn('ar', flow.action, flow.tables);
    const english = await replyIn('en', flow.action, flow.tables);
    assert.notEqual(arabic, english, `${flow.name} did not change with the locale`);
    for (const digits of flow.digits) {
      assert.ok(arabic.includes(digits), `${flow.name} Arabic lost ${digits}`);
      assert.ok(english.includes(digits), `${flow.name} English lost ${digits}`);
    }
  });
}

test('an unknown locale falls back to Arabic for every flow', async (t) => {
  // Keep the two replies for timestamped submissions on the same wall-clock second.
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-08-24T07:56:22.000Z') });
  for (const flow of FLOWS) {
    // A rider whose Telegram app reports a language Wasla does not support must get the
    // primary language, not a blank and not the key.
    const fallback = await replyIn('fr', flow.action, flow.tables);
    const arabic = await replyIn('ar', flow.action, flow.tables);
    assert.equal(fallback, arabic, `${flow.name} did not fall back to Arabic`);
  }
});

test('no rider reply mixes Arabic and English prose', async () => {
  // Private rider replies are single-language by design — bilingual rendering belongs to
  // the operations GROUP, where one message is read by many people. Mixing here would
  // also double message length against Telegram's 4096-character limit.
  for (const flow of FLOWS) {
    const english = await replyIn('en', flow.action, flow.tables);
    assert.doesNotMatch(english, ARABIC, `${flow.name} mixed Arabic into an English reply`);
  }
});

// ── Menu and keyboard ────────────────────────────────────────────────────────

test('the rider keyboard is drawn in the rider language', () => {
  const arabic = riderKeyboard('ar');
  const english = riderKeyboard('en');
  assert.equal(arabic.keyboard.length, english.keyboard.length);
  assert.deepEqual(
    arabic.keyboard.map((row) => row.length),
    english.keyboard.map((row) => row.length),
  );
  assert.notDeepEqual(arabic.keyboard, english.keyboard, 'the keyboard did not localize');
  for (const row of english.keyboard) {
    for (const button of row) {
      assert.doesNotMatch(button.text, ARABIC, `English keyboard had Arabic: ${button.text}`);
    }
  }
  for (const row of arabic.keyboard) {
    for (const button of row) {
      assert.match(button.text, ARABIC, `Arabic keyboard had no Arabic: ${button.text}`);
    }
  }
});

test('every declared menu action reaches a real reply or the orders family', () => {
  // Guards against a button whose handler does not exist — the failure that teaches a
  // rider to stop trusting the menu.
  const ORDERS_FAMILY = new Set(['orders_latest', 'orders_month', 'orders_target', 'orders_date']);
  for (const entry of RIDER_MENU_ACTIONS) {
    if (ORDERS_FAMILY.has(entry.action)) continue;
    for (const locale of ['ar', 'en']) {
      const parsed = parseRiderSelfServiceAction({ text: riderMenuLabel(entry.action, locale) });
      assert.ok(parsed, `${entry.action} (${locale}) is a button with no handler`);
    }
  }
});

test('every menu label is unique across both languages', () => {
  // A collision would route one button to another button's action.
  const labels = RIDER_MENU_ACTIONS.flatMap(
    (entry) => ['ar', 'en'].map((locale) => riderMenuLabel(entry.action, locale)),
  );
  assert.equal(new Set(labels).size, labels.length);
});

// ── Catalog integrity ────────────────────────────────────────────────────────

test('every rider catalog entry has both languages, and they differ', () => {
  const riderKeys = Object.keys(TELEGRAM_MESSAGES).filter((key) => key.startsWith('rider.'));
  assert.ok(riderKeys.length > 80, `expected a populated rider catalog, saw ${riderKeys.length}`);

  for (const key of riderKeys) {
    const entry = TELEGRAM_MESSAGES[key];
    assert.equal(typeof entry.ar, 'string', `${key} has no Arabic`);
    assert.equal(typeof entry.en, 'string', `${key} has no English`);
    assert.notEqual(entry.ar.trim(), '', `${key} Arabic is empty`);
    assert.notEqual(entry.en.trim(), '', `${key} English is empty`);
    // An entry made only of placeholders and punctuation carries no language, so there
    // is nothing for it to differ about. Same rule as core/locale.test.js.
    const isProse = /[A-Za-z\u0600-\u06FF]/u.test((entry.ar + entry.en).replace(/\{\w+\}/gu, ''));
    if (isProse) {
      assert.notEqual(entry.ar, entry.en, `${key} was never translated`);
    }
  }
});

test('no rider catalog entry carries Telegram markup', () => {
  // Rider replies are sent with no parse_mode, so an emphasis marker reaches the rider as
  // a literal character — which is exactly what the pre-T2b copy did with its `*bold*`.
  //
  // Underscores are NOT flagged: `/attendance_fix` is a command name, and a command name
  // is the one place an underscore legitimately appears in this copy.
  for (const [key, entry] of Object.entries(TELEGRAM_MESSAGES)) {
    if (!key.startsWith('rider.')) continue;
    for (const locale of ['ar', 'en']) {
      assert.doesNotMatch(entry[locale], /[*`~]|\[[^\]]*\]\(/u, `${key} (${locale}) contains markup`);
    }
  }
});

test('every rider reply stays inside a single Telegram message', async () => {
  // Telegram rejects a sendMessage over 4096 characters outright, so a long list is a
  // failed reply rather than a truncated one.
  const TELEGRAM_TEXT_LIMIT = 4096;
  for (const flow of FLOWS) {
    for (const locale of ['ar', 'en']) {
      const text = await replyIn(locale, flow.action, flow.tables);
      assert.ok(
        text.length <= TELEGRAM_TEXT_LIMIT,
        `${flow.name} (${locale}) produced ${text.length} characters`,
      );
    }
  }
});

test('the longest bounded list still fits, in both languages', async () => {
  // The violations reply is the only rider list whose length is driven by row count. It
  // is capped at 10 rows by its own query; this pins that 10 rows of the longest shape
  // still fit, so the cap and the limit cannot drift apart unnoticed.
  const violations = Array.from({ length: 10 }, (_, index) => ({
    id: `1111111${index}-1111-4111-8111-111111111111`,
    amount: 1234.56,
    incident_date: '2026-07-15',
    approval_status: 'pending',
    note: 'x'.repeat(400),
    created_at: '2026-07-15T10:00:00.000Z',
  }));
  for (const locale of ['ar', 'en']) {
    const text = await replyIn(locale, { kind: 'violations' }, {
      external_deductions: ok(violations),
      telegram_violation_acknowledgements: ok([]),
    });
    assert.ok(text.length <= 4096, `${locale} violations list was ${text.length} characters`);
  }
});
