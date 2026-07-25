/**
 * _aiTools.js regression tests.
 *
 * Two properties this file must keep:
 *  - what the tools return is serialised into the LLM conversation and sent to
 *    Groq, a third-party processor, so the payload is an export of personal data
 *  - date context must reflect Riyadh time, not the UTC clock of the server
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { executeAiTool, canAccessTool, buildNamePattern } = require('./_aiTools.js');

/**
 * Minimal Supabase query-builder double. Records the column list handed to
 * select() and resolves with the rows given.
 */
function makeSb(rows) {
  // `filters` records the bounds the tool asked for, which is the only way to
  // observe the date context through the public interface.
  const calls = { selected: null, table: null, filters: [] };
  const builder = {
    select(cols) { calls.selected = cols; return builder; },
    ilike() { return builder; },
    eq(col, value) { calls.filters.push(['eq', col, value]); return builder; },
    gte(col, value) { calls.filters.push(['gte', col, value]); return builder; },
    lte(col, value) { calls.filters.push(['lte', col, value]); return builder; },
    not() { return builder; },
    order() { return builder; },
    limit() { return Promise.resolve({ data: rows, error: null }); },
    then(resolve) { return Promise.resolve({ data: rows, error: null }).then(resolve); },
  };
  return {
    calls,
    from(table) { calls.table = table; return builder; },
  };
}

/** Runs `fn` with `new Date()` and Date.now() pinned to a fixed instant. */
async function atInstant(iso, fn) {
  const RealDate = Date;
  const fixed = new RealDate(iso);
  globalThis.Date = class extends RealDate {
    constructor(...args) {
      super(...(args.length ? args : [fixed]));
    }
    static now() { return fixed.getTime(); }
  };
  try {
    return await fn();
  } finally {
    globalThis.Date = RealDate;
  }
}

// ─── W-034: personal data sent to a third-party LLM ──────────────────────────

test('get_employee_details does not request national_id or phone', async () => {
  // No administrative question needs them, and transmitting a national identity
  // number to an external processor is materially different from showing it in
  // the UI. Adding a column here means deciding it may leave the platform.
  const sb = makeSb([{ id: 'e1', name: 'أحمد' }]);
  await executeAiTool(sb, 'admin', 'get_employee_details', { name: 'أحمد' });

  assert.ok(sb.calls.selected, 'select() must have been called');
  assert.doesNotMatch(sb.calls.selected, /national_id/, 'national_id must not be sent to Groq');
  assert.doesNotMatch(sb.calls.selected, /\bphone\b/, 'phone must not be sent to Groq');
});

test('get_employee_details still returns the fields an admin question needs', async () => {
  const sb = makeSb([{ id: 'e1', name: 'أحمد' }]);
  await executeAiTool(sb, 'admin', 'get_employee_details', { name: 'أحمد' });

  for (const column of ['id', 'name', 'city', 'status', 'job_title', 'residency_expiry']) {
    assert.match(sb.calls.selected, new RegExp(`\\b${column}\\b`), `${column} should still be selected`);
  }
});

test('base_salary is selected for finance roles and withheld from others', async () => {
  const forAdmin = makeSb([]);
  await executeAiTool(forAdmin, 'admin', 'get_employee_details', { name: 'x' });
  assert.match(forAdmin.calls.selected, /base_salary/);

  const forHr = makeSb([]);
  await executeAiTool(forHr, 'hr', 'get_employee_details', { name: 'x' });
  assert.doesNotMatch(forHr.calls.selected, /base_salary/);
});

test('the result tells the model the withheld fields are unavailable', async () => {
  // Otherwise the model may assert the employee has no phone number on record.
  const sb = makeSb([{ id: 'e1', name: 'أحمد' }]);
  const result = await executeAiTool(sb, 'admin', 'get_employee_details', { name: 'أحمد' });

  assert.equal(result.found, true);
  assert.match(result.note, /الهوية|الجوال/);
});

// ─── Tool authorisation ──────────────────────────────────────────────────────

test('salary and advance tools stay restricted to admin and finance', () => {
  for (const tool of ['get_salary_summary', 'get_advances_summary']) {
    assert.equal(canAccessTool('admin', tool), true);
    assert.equal(canAccessTool('finance', tool), true);
    assert.equal(canAccessTool('viewer', tool), false);
    assert.equal(canAccessTool('operations', tool), false);
    assert.equal(canAccessTool(null, tool), false);
  }
});

test('a denied sensitive tool returns an error rather than data', async () => {
  const result = await executeAiTool(makeSb([]), 'viewer', 'get_salary_summary', {});
  assert.ok(result.error, 'must not return a data payload');
});

test('an unknown tool name is rejected', async () => {
  const result = await executeAiTool(makeSb([]), 'admin', 'not_a_real_tool', {});
  assert.match(result.error, /Unknown tool/);
});

// ─── LIKE pattern escaping ───────────────────────────────────────────────────

test('name patterns escape LIKE wildcards so a search cannot widen itself', () => {
  assert.equal(buildNamePattern('a%b'), '%a\\%b%');
  assert.equal(buildNamePattern('a_b'), '%a\\_b%');
  assert.equal(buildNamePattern('  أحمد  '), '%أحمد%');
  assert.equal(buildNamePattern('   '), null);
  assert.equal(buildNamePattern(''), null);
});

// ─── W-042: date context must follow Riyadh time, not the server's UTC clock ──

test('"today" follows Riyadh time, not the server UTC clock', async () => {
  // 22:30Z on the 15th is already the 16th in Riyadh (UTC+3). Deriving the day
  // from toISOString() answered "how many orders today?" with the PREVIOUS day's
  // data for the first three hours of every local day.
  await atInstant('2026-07-15T22:30:00Z', async () => {
    const sb = makeSb([]);
    await executeAiTool(sb, 'admin', 'get_orders_summary', { period: 'today' });

    const bounds = sb.calls.filters.filter(([op]) => op === 'gte' || op === 'lte');
    assert.deepEqual(bounds, [
      ['gte', 'date', '2026-07-16'],
      ['lte', 'date', '2026-07-16'],
    ], 'must query the Riyadh date (16th), not the UTC date (15th)');
  });
});

test('"today" also follows Riyadh time across a month boundary', async () => {
  // 21:00Z on 31 July is already 1 August locally — the UTC derivation would put
  // the query in the wrong month entirely.
  await atInstant('2026-07-31T21:00:00Z', async () => {
    const sb = makeSb([]);
    await executeAiTool(sb, 'admin', 'get_attendance_summary', { period: 'today' });

    const bounds = sb.calls.filters.filter(([op]) => op === 'gte' || op === 'lte');
    assert.deepEqual(bounds, [
      ['gte', 'date', '2026-08-01'],
      ['lte', 'date', '2026-08-01'],
    ]);
  });
});

test('the month range spans the first to the last day, including a leap February', async () => {
  await atInstant('2028-02-10T09:00:00Z', async () => {
    const sb = makeSb([]);
    const result = await executeAiTool(sb, 'admin', 'get_orders_summary', { period: 'this_month' });

    const bounds = sb.calls.filters.filter(([op]) => op === 'gte' || op === 'lte');
    assert.deepEqual(bounds, [
      ['gte', 'date', '2028-02-01'],
      ['lte', 'date', '2028-02-29'], // 2028 is a leap year
    ]);
    assert.equal(result.period, 'الشهر الحالي');
  });
});

test('the month label matches the month actually queried', async () => {
  await atInstant('2026-07-31T21:00:00Z', async () => {
    // Local date is 2026-08-01, so the reported month must be August.
    const result = await executeAiTool(makeSb([]), 'admin', 'get_salary_summary', {});
    assert.equal(result.month, '2026-08');
  });
});
