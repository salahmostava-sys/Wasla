import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDailyDataMap, filterDailyDataByAppIds, calculatePlatformTotals } from '../../../frontend/modules/orders/lib/gridHelpers.ts';

function monthlyFixture(employees, apps) {
  const expected = Object.fromEntries(apps.map(app => [app.id, 0]));
  const rows = [];
  for (let employee = 0; employee < employees.length; employee++) {
    for (let app = 0; app < apps.length; app++) {
      for (let day = 1; day <= 30; day++) {
        const orders = (employee + app + day) % 15;
        rows.push({ employee_id: employees[employee].id, app_id: apps[app].id,
          date: `2026-09-${String(day).padStart(2, '0')}`, orders_count: orders });
        expected[apps[app].id] += orders;
      }
    }
  }
  return { rows, expected };
}

test('45,000 synthetic monthly order rows retain correct platform totals', () => {
  const employees = Array.from({ length: 500 }, (_, i) => ({ id: `fixture-employee-${i}` }));
  const apps = Array.from({ length: 3 }, (_, i) => ({ id: `fixture-app-${i}` }));
  const { rows, expected } = monthlyFixture(employees, apps);
  const selected = new Set(apps.slice(0, 2).map(app => app.id));
  const samples = [];
  for (let run = 0; run < 10; run++) {
    const started = performance.now();
    const data = filterDailyDataByAppIds(buildDailyDataMap(rows), selected);
    const totals = calculatePlatformTotals(apps.slice(0, 2), employees, [], data);
    const elapsed = performance.now() - started;
    assert.deepEqual(totals, Object.fromEntries(apps.slice(0, 2).map(app => [app.id, expected[app.id]])));
    assert.equal(Object.keys(data).length, 30000);
    if (run > 0) samples.push(Math.round(elapsed * 10) / 10);
  }
  const sorted = [...samples].sort((a, b) => a - b);
  process.stdout.write(`${JSON.stringify({ rows: rows.length, employees: employees.length, apps: apps.length,
    fixtureJsonBytes: Buffer.byteLength(JSON.stringify(rows)), samplesMs: samples,
    medianMs: sorted[4], p95Ms: sorted[8], scope: 'CPU transforms only; excludes network, SQL and rendering' })}\n`);
});
