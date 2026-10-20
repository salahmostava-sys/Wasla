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
const {
  executeAiTool,
  canAccessTool,
  buildNamePattern,
  callGroqChat,
} = require('../../../api/_aiTools.js');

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
    // Paged reads: hand back the requested slice, like PostgREST does.
    range(from, to) { calls.ranges = [...(calls.ranges ?? []), [from, to]]; return Promise.resolve({ data: rows.slice(from, to + 1), error: null }); },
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

// ─── Groq transport reliability ──────────────────────────────────────────────

test('Groq calls propagate the request id and validate the response shape', async () => {
  const realFetch = globalThis.fetch;
  let capturedInit;
  globalThis.fetch = async (_url, init) => {
    capturedInit = init;
    return {
      ok: true,
      json: async () => ({ choices: [{ message: { role: 'assistant', content: 'ok' } }] }),
    };
  };

  try {
    const message = await callGroqChat(
      'test-key',
      'https://groq.example',
      [{ role: 'user', content: 'hello' }],
      null,
      'test-model',
      { requestId: 'request-123', timeoutMs: 100 },
    );

    assert.equal(message.content, 'ok');
    assert.equal(capturedInit.headers['X-Request-ID'], 'request-123');
    assert.ok(capturedInit.signal instanceof AbortSignal);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('Groq calls use the supported low-latency model when no override is configured', async () => {
  const realFetch = globalThis.fetch;
  const previousModel = process.env.GROQ_MODEL;
  let requestBody;
  delete process.env.GROQ_MODEL;
  globalThis.fetch = async (_url, init) => {
    requestBody = JSON.parse(init.body);
    return {
      ok: true,
      json: async () => ({ choices: [{ message: { content: 'ok' } }] }),
    };
  };

  try {
    await callGroqChat('test-key', 'https://groq.example', [], null, null);
    assert.equal(requestBody.model, 'llama-3.1-8b-instant');
  } finally {
    globalThis.fetch = realFetch;
    if (previousModel === undefined) delete process.env.GROQ_MODEL;
    else process.env.GROQ_MODEL = previousModel;
  }
});

test('Groq calls reject an empty choices array as an upstream contract error', async () => {
  const realFetch = globalThis.fetch;
  let returnInvalid = false;
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => returnInvalid
      ? ({ choices: [] })
      : ({ choices: [{ message: { content: 'reset' } }] }),
  });

  try {
    await callGroqChat('test-key', 'https://groq.example', [], null, 'test-model');
    returnInvalid = true;
    await assert.rejects(
      callGroqChat('test-key', 'https://groq.example', [], null, 'test-model'),
      (error) => error?.code === 'GROQ_INVALID_RESPONSE',
    );
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('Groq calls abort at the deadline and open the circuit after repeated failures', async () => {
  const realFetch = globalThis.fetch;
  const realNow = Date.now;
  let fetchCalls = 0;
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({ choices: [{ message: { content: 'reset' } }] }),
  });

  try {
    await callGroqChat('test-key', 'https://groq.example', [], null, 'test-model');
    globalThis.fetch = async (_url, init) => {
      fetchCalls += 1;
      if (fetchCalls === 1) {
        return new Promise((_resolve, reject) => {
          init.signal.addEventListener('abort', () => {
            const error = new Error('aborted');
            error.name = 'AbortError';
            reject(error);
          }, { once: true });
        });
      }
      return { ok: false, status: 503, text: async () => 'unavailable' };
    };

    await assert.rejects(
      callGroqChat('test-key', 'https://groq.example', [], null, 'test-model', {
        timeoutMs: 5,
      }),
      (error) => error?.code === 'GROQ_TIMEOUT',
    );
    await assert.rejects(
      callGroqChat('test-key', 'https://groq.example', [], null, 'test-model'),
      (error) => error?.code === 'GROQ_UPSTREAM_ERROR',
    );
    await assert.rejects(
      callGroqChat('test-key', 'https://groq.example', [], null, 'test-model'),
      (error) => error?.code === 'GROQ_UPSTREAM_ERROR',
    );
    await assert.rejects(
      callGroqChat('test-key', 'https://groq.example', [], null, 'test-model'),
      (error) => error?.code === 'GROQ_CIRCUIT_OPEN',
    );
    assert.equal(fetchCalls, 3, 'an open circuit must reject before another network call');

    Date.now = () => realNow() + 31_000;
    globalThis.fetch = async () => ({
      ok: true,
      json: async () => ({ choices: [{ message: { content: 'recovered' } }] }),
    });
    const recovered = await callGroqChat(
      'test-key',
      'https://groq.example',
      [],
      null,
      'test-model',
    );
    assert.equal(recovered.content, 'recovered');
  } finally {
    Date.now = realNow;
    globalThis.fetch = realFetch;
  }
});

// ─── Silent 1,000-row cap ────────────────────────────────────────────────────

test('summaries read past the 1,000-row response cap instead of under-counting', async () => {
  const rows = Array.from({ length: 2_500 }, (_, i) => ({ id: `s${i}`, is_approved: i % 2 === 0, net_salary: 10 }));
  const sb = makeSb(rows);
  const result = await executeAiTool(sb, 'admin', 'get_salary_summary', {});
  assert.equal(result.total_records, 2_500);
  assert.equal(result.total_amount, 25_000);
  assert.equal(result.paid, 1_250);
  assert.deepEqual(sb.calls.ranges, [[0, 999], [1000, 1999], [2000, 2999]]);
});

test('maintenance summary filters on maintenance_date and sums total_cost', async () => {
  const sb = makeSb([{ id: 'm1', total_cost: '150.5', status: 'done' }, { id: 'm2', total_cost: 49.5, status: 'open' }]);
  const result = await executeAiTool(sb, 'admin', 'get_maintenance_summary', {});
  assert.match(sb.calls.selected, /total_cost/);
  assert.ok(sb.calls.filters.some(([op, col]) => op === 'gte' && col === 'maintenance_date'));
  assert.ok(!sb.calls.filters.some(([, col]) => col === 'date'));
  assert.equal(result.total_cost, 200);
  assert.equal(result.records, 2);
});
