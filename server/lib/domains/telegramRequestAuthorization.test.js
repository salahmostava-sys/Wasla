import test from 'node:test';
import assert from 'node:assert/strict';

import { assertTelegramPermission, getRiderRequests, getRiderRequestPhoto } from './telegram.js';
import { REQUEST_TYPES_BY_MODULE } from '../telegram/requests/catalog.js';
import { validateTelegramRequest } from '../requestValidation.js';

/**
 * Security regression coverage for the two CRITICAL findings.
 *
 * A — rider requests are not one queue. `iban_update` changes where a rider's
 *     salary is paid; attendance permissions must not reach it. Authorization is
 *     by request TYPE, derived from the stored row.
 *
 * B — the photo endpoint used to hand the browser
 *     `https://api.telegram.org/file/bot<TOKEN>/…`, leaking full control of the
 *     bot, and it accepted an arbitrary client-supplied `file_id` that nothing
 *     could authorize. Photos are now addressed by REQUEST id.
 */

const ATTENDANCE_TYPES = ['check_in', 'check_out', 'attendance_correction'];
const SETTINGS_TYPES = ['attendance_correction', 'vehicle_fault', 'iban_update', 'check_in', 'check_out'];

const BOT_TOKEN = '1234567890:AAHtesttokenvaluethatmustneverleak';

function queryClient(rows) {
  const filters = [];
  const client = {
    from(table) {
      const result = table === 'telegram_rider_requests'
        ? { data: rows, error: null }
        : { data: [], error: null };
      const builder = {
        select: () => builder,
        in: (column, values) => { filters.push({ table, column, values }); return builder; },
        eq: () => builder,
        order: () => builder,
        limit: async () => result,
        then: (resolve) => resolve(result),
      };
      return builder;
    },
  };
  return { client, filters };
}

// ─── A. request-type authorization ───────────────────────────────────────────

test('A: an attendance-scoped caller never receives iban_update rows from the database', async () => {
  const { client, filters } = queryClient([]);

  await getRiderRequests(client, 'pending', ATTENDANCE_TYPES);

  const typeFilter = filters.find((f) => f.table === 'telegram_rider_requests' && f.column === 'request_type');
  assert.ok(typeFilter, 'request_type must be filtered in the query itself');
  assert.ok(!typeFilter.values.includes('iban_update'));
  assert.deepEqual(typeFilter.values, ATTENDANCE_TYPES);
});

test('A: the settings-authorized IBAN workflow still works', async () => {
  const { client, filters } = queryClient([
    { id: 'r-iban', employee_id: 'e1', request_type: 'iban_update', status: 'pending' },
  ]);

  const rows = await getRiderRequests(client, 'pending', SETTINGS_TYPES);

  const typeFilter = filters.find((f) => f.column === 'request_type');
  assert.ok(typeFilter.values.includes('iban_update'), 'settings scope must retain IBAN access');
  assert.equal(rows[0].request_type, 'iban_update');
});

test('A: authorization is enforced server-side, not by trusting a frontend filter', async () => {
  // Even when the database would hand back an IBAN row, an attendance-scoped
  // caller must have constrained the QUERY. This is the difference between "the
  // UI hides it" and "it was never sent".
  const { client, filters } = queryClient([
    { id: 'r-iban', employee_id: 'e1', request_type: 'iban_update', new_iban: 'SA00', status: 'pending' },
  ]);

  await getRiderRequests(client, 'all', ATTENDANCE_TYPES);

  const typeFilter = filters.find((f) => f.column === 'request_type');
  assert.deepEqual(typeFilter.values, ATTENDANCE_TYPES);
  assert.ok(!typeFilter.values.includes('iban_update'));
});

test('A: an unauthorized caller is refused rather than served an unfiltered list', async () => {
  const { client } = queryClient([]);
  for (const noTypes of [[], null, undefined]) {
    await assert.rejects(() => getRiderRequests(client, 'pending', noTypes), /permission/i);
  }
});

// ─── B. photo access ─────────────────────────────────────────────────────────

function photoClient(request) {
  return {
    from() {
      return {
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: request, error: null }) }) }),
      };
    },
  };
}

test('B: the old get_file_url action no longer exists in the request schema', () => {
  const result = validateTelegramRequest({ action: 'get_file_url', file_id: 'AgACAgQAAx' });
  assert.equal(result.ok, false, 'get_file_url must be rejected outright');
});

test('B: an arbitrary client-supplied file_id is not accepted by the photo action', () => {
  const withFileId = validateTelegramRequest({ action: 'get_request_photo', file_id: 'AgACAgQAAx' });
  assert.equal(withFileId.ok, false, 'file_id is not part of the photo contract');

  const withBoth = validateTelegramRequest({
    action: 'get_request_photo',
    request_id: '11111111-1111-4111-8111-111111111111',
    file_id: 'AgACAgQAAx',
  });
  assert.equal(withBoth.ok, false, 'a smuggled file_id must not be tolerated alongside request_id');
});

test('B: the photo action addresses a request id, and only a valid uuid', () => {
  const good = validateTelegramRequest({
    action: 'get_request_photo',
    request_id: '11111111-1111-4111-8111-111111111111',
  });
  assert.equal(good.ok, true);

  const bad = validateTelegramRequest({ action: 'get_request_photo', request_id: 'not-a-uuid' });
  assert.equal(bad.ok, false);
});

test('B: a request outside the caller\'s authorized types is refused as not-found', async () => {
  // Same answer as a genuinely missing request, so request ids cannot be probed.
  const client = photoClient({
    id: 'r-iban', request_type: 'iban_update', telegram_photo_file_id: 'file-secret',
  });

  await assert.rejects(
    () => getRiderRequestPhoto(client, { bot_token: BOT_TOKEN }, 'r-iban', ATTENDANCE_TYPES),
    (error) => error.status === 404 && /not found/i.test(error.message),
  );
});

test('B: a missing request is refused identically', async () => {
  const client = photoClient(null);
  await assert.rejects(
    () => getRiderRequestPhoto(client, { bot_token: BOT_TOKEN }, 'r-missing', ATTENDANCE_TYPES),
    (error) => error.status === 404,
  );
});

test('B: an unauthorized caller with no types is refused before any lookup', async () => {
  const client = photoClient({ id: 'r1', request_type: 'check_in', telegram_photo_file_id: 'f' });
  await assert.rejects(
    () => getRiderRequestPhoto(client, { bot_token: BOT_TOKEN }, 'r1', []),
    (error) => error.status === 403,
  );
});

test('B: an authorized attendance photo is returned as image data, using the STORED file_id', async () => {
  const storedFileId = 'stored-file-id-from-the-row';
  const client = photoClient({
    id: 'r-checkin', request_type: 'check_in', telegram_photo_file_id: storedFileId,
  });

  const telegramCalls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    telegramCalls.push(String(url));
    return {
      ok: true,
      headers: { get: () => 'image/jpeg' },
      arrayBuffer: async () => new Uint8Array([0xFF, 0xD8, 0xFF, 0xE0]).buffer,
    };
  };

  try {
    const result = await getRiderRequestPhoto(
      client,
      { bot_token: BOT_TOKEN },
      'r-checkin',
      ATTENDANCE_TYPES,
      // Inject the bot call so the test does not reach the network for getFile.
      async (token, method, params) => {
        telegramCalls.push(`${method}:${params.file_id}`);
        return { ok: true, result: { file_path: 'photos/file_1.jpg' } };
      },
    );

    assert.equal(result.ok, true);
    assert.equal(result.content_type, 'image/jpeg');
    assert.match(result.data_url, /^data:image\/jpeg;base64,/);

    // The file id came from the stored row, not from any caller input.
    assert.ok(
      telegramCalls.some((c) => c === `getFile:${storedFileId}`),
      'the request row\'s own file_id must be what is exchanged with Telegram',
    );

    // The whole point: nothing returned to the browser carries the token.
    const serialized = JSON.stringify(result);
    assert.ok(!serialized.includes(BOT_TOKEN), 'bot token must never appear in the response');
    assert.ok(!serialized.includes('api.telegram.org'), 'no Telegram file URL may be returned');
    assert.ok(!/bot\d+:/u.test(serialized), 'no bot-token-shaped value may be returned');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

// ─── C. queue access uses the effective permission rule ──────────────────────

const ALL_REQUEST_TYPES = REQUEST_TYPES_BY_MODULE.settings;

/** Admin client answering profiles / user_permissions / user_roles like the effective rule reads them. */
function permissionClient({ profile = { is_active: true, is_super_admin: false }, permissions = {}, roles = [] } = {}) {
  return {
    from(table) {
      const filters = {};
      const builder = {
        select: () => builder,
        eq: (column, value) => { filters[column] = value; return builder; },
        maybeSingle: async () => {
          if (table === 'profiles') return { data: profile, error: null };
          if (table === 'user_permissions') return { data: permissions[filters.permission_key] ?? null, error: null };
          return { data: null, error: null };
        },
        then: (resolve) => resolve({ data: table === 'user_roles' ? roles.map((role) => ({ role })) : [], error: null }),
      };
      return builder;
    },
  };
}

for (const action of ['get_rider_requests', 'get_request_photo']) {
  test(`C: ${action} opens for a Super Admin with no explicit permission rows`, async () => {
    const admin = permissionClient({ profile: { is_active: true, is_super_admin: true } });
    const { allowedTypes } = await assertTelegramPermission(null, 'u1', action, admin);
    assert.deepEqual([...allowedTypes].sort(), [...ALL_REQUEST_TYPES].sort());
  });

  test(`C: ${action} stays scoped to the explicit attendance grant`, async () => {
    const admin = permissionClient({ permissions: { attendance: { can_view: true, can_edit: false } } });
    const { allowedTypes } = await assertTelegramPermission(null, 'u1', action, admin);
    assert.deepEqual([...allowedTypes].sort(), [...ATTENDANCE_TYPES].sort());
  });

  test(`C: ${action} refuses an inactive Super Admin`, async () => {
    const admin = permissionClient({ profile: { is_active: false, is_super_admin: true } });
    await assert.rejects(() => assertTelegramPermission(null, 'u1', action, admin), { status: 403 });
  });

  test(`C: ${action} refuses the admin role without explicit rows (no role-template fallback)`, async () => {
    const admin = permissionClient({ roles: ['admin'] });
    await assert.rejects(() => assertTelegramPermission(null, 'u1', action, admin), { status: 403 });
  });

  test(`C: ${action} lets an explicit deny win over the admin role`, async () => {
    const admin = permissionClient({
      roles: ['admin'],
      permissions: { settings: { can_view: false, can_edit: false }, attendance: { can_view: false, can_edit: false } },
    });
    await assert.rejects(() => assertTelegramPermission(null, 'u1', action, admin), { status: 403 });
  });

  test(`C: ${action} refuses a caller with no grant at all`, async () => {
    await assert.rejects(() => assertTelegramPermission(null, 'u1', action, permissionClient()), { status: 403 });
  });
}
