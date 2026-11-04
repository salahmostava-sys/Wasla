import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { executeTelegramAction } from '../../domains/telegram.js';
import { TELEGRAM_ACTIONS } from './actions.js';
import { TELEGRAM_ACTION_SCHEMAS } from './schemas.js';

/** Admin client whose employee row is fully sendable, so a stray fall-through would deliver. */
function sendableClient() {
  const query = {
    select() { return query; },
    eq() { return query; },
    maybeSingle() {
      return Promise.resolve({
        data: {
          id: 'e1', name: 'أحمد', telegram_chat_id: '555', telegram_notifications_enabled: true,
        },
        error: null,
      });
    },
    single() { return query.maybeSingle(); },
    insert() { return query; },
    update() { return query; },
    then(resolve) { return resolve({ data: [], error: null }); },
  };
  return { from: () => query, rpc: () => Promise.resolve({ data: null, error: null }) };
}

test('an unknown action is a 400 and sends nothing', async () => {
  const realFetch = globalThis.fetch;
  const fetchCalls = [];
  globalThis.fetch = async (...args) => {
    fetchCalls.push(args);
    return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), { status: 200 });
  };
  try {
    await assert.rejects(
      executeTelegramAction(
        sendableClient(),
        { bot_token: '123456:TEST', enabled: true, rider_message_template: '{EMPLOYEE_NAME} {DATE}' },
        {
          action: 'definitely_not_an_action', employee_id: 'e1', notification_date: '2026-11-03',
          daily_orders: 3, month_total: 40, target: 100,
        },
        {},
      ),
      (error) => error.status === 400 && /Unknown action/u.test(error.message),
    );
    assert.equal(fetchCalls.length, 0, 'nothing may be sent to Telegram');
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('every action has a schema, a permission and a runner', () => {
  const names = Object.keys(TELEGRAM_ACTIONS);
  assert.deepEqual([...names].sort(), Object.keys(TELEGRAM_ACTION_SCHEMAS).sort());
  for (const name of names) {
    const entry = TELEGRAM_ACTIONS[name];
    assert.equal(typeof entry.schema?.safeParse, 'function', `${name} schema`);
    assert.equal(typeof entry.run, 'function', `${name} runner`);
    const { permission } = entry;
    const declared = permission?.selfAuthorizing === true
      || typeof permission?.requestScoped === 'string'
      || (typeof permission?.module === 'string' && ['can_view', 'can_edit'].includes(permission?.field));
    assert.ok(declared, `${name} permission`);
    assert.equal(entry.schema.shape.action.value, name, `${name} schema discriminator`);
  }
});

test('the frontend action list matches the table', () => {
  const source = readFileSync(new URL('../../../../frontend/services/telegramService.ts', import.meta.url), 'utf8');
  const frontend = new Set([...source.matchAll(/action: '([a-z_]+)'/gu)].map((match) => match[1]));
  assert.ok(frontend.size > 30);
  for (const name of frontend) assert.ok(TELEGRAM_ACTIONS[name], `frontend uses ${name}, missing from the table`);
});

test('every table action is named by the frontend service', () => {
  const source = readFileSync(new URL('../../../../frontend/services/telegramService.ts', import.meta.url), 'utf8');
  const frontend = new Set([...source.matchAll(/action: '([a-z_]+)'/gu)].map((match) => match[1]));
  for (const name of Object.keys(TELEGRAM_ACTIONS)) assert.ok(frontend.has(name), `${name} is in the table but the frontend never calls it`);
});

// The permission semantics as they were before the table existed, pinned so a
// refactor can neither widen nor narrow any action.
const EXPECTED_PERMISSIONS = {
  get_settings: 'settings.can_view', get_audience: 'settings.can_view', get_bot_roles: 'settings.can_view',
  test_bot_connection: 'settings.can_edit', read_webhook_status: 'settings.can_edit',
  update_group_language_mode: 'settings.can_edit', test_bot_token: 'settings.can_edit',
  save_bot_token: 'settings.can_edit', update_operations_group: 'settings.can_edit',
  configure_rider_menu: 'settings.can_edit', update_settings: 'settings.can_edit',
  send_test_to_me: 'settings.can_edit', delivery_history: 'settings.can_view',
  delivery_details: 'settings.can_view', retry_delivery: 'settings.can_edit',
  rider_simulator: 'settings.can_view', actor_mapping_list: 'settings.can_view',
  actor_candidate_list: 'settings.can_view', actor_link_create: 'settings.can_edit',
  actor_mapping_update: 'settings.can_edit', alert_config_get: 'settings.can_view',
  alert_config_update: 'settings.can_edit', broadcast: 'settings.can_edit',
  employee_test: 'employees.can_edit', rider_daily_preview: 'orders.can_edit',
  rider_daily_batch: 'orders.can_edit', violation_notice_preview: 'violation_resolver.can_view',
  violation_notice_batch: 'violation_resolver.can_edit', get_telegram_dashboard_stats: 'settings.can_view',
  inspect_telegram_bot: 'settings.can_view', get_rider_requests: 'requestScoped.can_view',
  get_request_photo: 'requestScoped.can_view', resolve_rider_request: 'selfAuthorizing',
  campaign_list: 'settings.can_view', campaign_create: 'settings.can_edit',
  campaign_send: 'settings.can_edit', campaign_progress: 'settings.can_view',
  salary_slip_payroll_status: 'salaries.can_view', salary_slip_send_preview: 'salaries.can_view',
  salary_slip_send_batch: 'salaries.can_edit', salary_slip_resend: 'salaries.can_edit',
  salary_slip_upload: 'salaries.can_edit', salary_slip_delivery_log: 'salaries.can_view',
};

test('the table keeps every action permission exactly as before', () => {
  const actual = {};
  for (const [name, { permission }] of Object.entries(TELEGRAM_ACTIONS)) {
    if (permission.selfAuthorizing) actual[name] = 'selfAuthorizing';
    else if (permission.requestScoped) actual[name] = `requestScoped.${permission.requestScoped}`;
    else actual[name] = `${permission.module}.${permission.field}`;
  }
  assert.deepEqual(actual, EXPECTED_PERMISSIONS);
  const payroll = Object.keys(TELEGRAM_ACTIONS).filter((name) => TELEGRAM_ACTIONS[name].payrollRole);
  assert.deepEqual(payroll, Object.keys(TELEGRAM_ACTIONS).filter((name) => name.startsWith('salary_slip_')));
});

test('inherited object keys are not actions', async () => {
  for (const name of ['__proto__', 'constructor', 'toString']) {
    await assert.rejects(
      executeTelegramAction(sendableClient(), { bot_token: 'x' }, { action: name }, {}),
      (error) => error.status === 400,
    );
  }
});
