import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  approveDriftBaseline,
  buildDriftBaseline,
  summarizeDriftDifferences,
  verifyDriftBaselineCandidate,
  verifyDriftBaseline,
} from './drift-baseline.mjs';

const PROJECT = 'plxpehtkabmfkdlgjyin';
const BOUNDARY = '20260819030000';
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function difference(overrides = {}) {
  return {
    section: 'grants',
    id: 'public|employees|anon|SELECT',
    kind: 'remote-only',
    field: 'privilege',
    local: null,
    remote: { schema_name: 'public', relation_name: 'employees', grantee: 'anon', privilege_type: 'SELECT' },
    ...overrides,
  };
}

function historicApproveSalaryRecordsDifference() {
  return {
    section: 'routines',
    id: 'private|private.approve_salary_records(jsonb)',
    kind: 'field',
    field: 'routine_body',
    local: { catalog_fingerprint: '5bedc86592ef39d24fb69ba0c2dcb802edba1ea03a430b26b2c133a5094c2b61' },
    remote: { catalog_fingerprint: '637c1f8aa0521cd8161da3320f9d8d9b24ba6f2495f5dae3c88d83af1ff55353' },
  };
}

function approvedBaseline(differences = [difference()]) {
  return buildDriftBaseline({
    projectRef: PROJECT,
    baselineThroughMigration: BOUNDARY,
    differences,
    generatedAt: '2026-08-23T00:00:00.000Z',
    approvedAt: '2026-08-23T01:00:00.000Z',
    approvedBy: 'operator',
    approvalReason: 'Reviewed historical Production drift.',
    status: 'approved',
  });
}

test('exact historical baseline match passes', () => {
  const differences = [difference()];
  const result = verifyDriftBaseline({
    baseline: approvedBaseline(differences),
    projectRef: PROJECT,
    baselineThroughMigration: BOUNDARY,
    differences,
  });
  assert.equal(result.ok, true, result.errors.join('\n'));
  assert.equal(result.driftCount, 1);
  assert.equal(result.newDriftCount, 0);
});

test('same count with a changed drift item blocks', () => {
  const result = verifyDriftBaseline({
    baseline: approvedBaseline(),
    projectRef: PROJECT,
    baselineThroughMigration: BOUNDARY,
    differences: [difference({ remote: { privilege_type: 'INSERT' } })],
  });
  assert.equal(result.ok, false);
  assert.match(result.errors.join('\n'), /hash|entries/iu);
  assert.equal(result.newDriftCount, 1);
});

test('one new drift item blocks', () => {
  const baselineDifferences = [difference()];
  const result = verifyDriftBaseline({
    baseline: approvedBaseline(baselineDifferences),
    projectRef: PROJECT,
    baselineThroughMigration: BOUNDARY,
    differences: [...baselineDifferences, difference({ id: 'public|orders|anon|SELECT' })],
  });
  assert.equal(result.ok, false);
  assert.match(result.errors.join('\n'), /count|hash|entries/iu);
  assert.equal(result.newDriftCount, 1);
});

test('a disappeared baseline item blocks', () => {
  const result = verifyDriftBaseline({
    baseline: approvedBaseline(),
    projectRef: PROJECT,
    baselineThroughMigration: BOUNDARY,
    differences: [],
  });
  assert.equal(result.ok, false);
  assert.match(result.errors.join('\n'), /count|hash|entries/iu);
  assert.equal(result.newDriftCount, 0);
});

test('wrong project and migration boundary block', () => {
  const result = verifyDriftBaseline({
    baseline: approvedBaseline(),
    projectRef: 'wrong-project',
    baselineThroughMigration: '20260818000000',
    differences: [difference()],
  });
  assert.equal(result.ok, false);
  assert.match(result.errors.join('\n'), /project|boundary/iu);
});

test('tampered baseline fingerprint blocks', () => {
  const baseline = approvedBaseline();
  baseline.canonical_drift_hash = 'f'.repeat(64);
  const result = verifyDriftBaseline({
    baseline,
    projectRef: PROJECT,
    baselineThroughMigration: BOUNDARY,
    differences: [difference()],
  });
  assert.equal(result.ok, false);
  assert.match(result.errors.join('\n'), /hash/iu);
});

test('candidate or missing approval metadata blocks', () => {
  const baseline = buildDriftBaseline({
    projectRef: PROJECT,
    baselineThroughMigration: BOUNDARY,
    differences: [difference()],
    generatedAt: '2026-08-23T00:00:00.000Z',
  });
  const result = verifyDriftBaseline({
    baseline,
    projectRef: PROJECT,
    baselineThroughMigration: BOUNDARY,
    differences: [difference()],
  });
  assert.equal(result.ok, false);
  assert.match(result.errors.join('\n'), /approved|status/iu);
});

test('candidate identity can be verified before approval', () => {
  const differences = [difference()];
  const candidate = buildDriftBaseline({
    projectRef: PROJECT,
    baselineThroughMigration: BOUNDARY,
    differences,
    generatedAt: '2026-08-23T00:00:00.000Z',
    status: 'candidate',
  });
  const result = verifyDriftBaselineCandidate({
    baseline: candidate,
    projectRef: PROJECT,
    baselineThroughMigration: BOUNDARY,
    differences,
  });
  assert.equal(result.ok, true, result.errors.join('\n'));
});

test('candidate promotion requires explicit approval metadata and preserves identity', () => {
  const candidate = buildDriftBaseline({
    projectRef: PROJECT,
    baselineThroughMigration: BOUNDARY,
    differences: [difference()],
    generatedAt: '2026-08-23T00:00:00.000Z',
    status: 'candidate',
  });
  const approved = approveDriftBaseline({
    candidate,
    approvedAt: '2026-08-23T01:00:00.000Z',
    approvedBy: 'operator',
    approvalReason: 'Reviewed historical Production drift.',
  });
  assert.equal(approved.status, 'approved');
  assert.equal(approved.project_ref, PROJECT);
  assert.equal(approved.baseline_through_migration, BOUNDARY);
  assert.equal(approved.canonical_drift_hash, candidate.canonical_drift_hash);
  assert.equal(approved.approved_by, 'operator');
  assert.equal(verifyDriftBaseline({
    baseline: approved,
    projectRef: PROJECT,
    baselineThroughMigration: BOUNDARY,
    differences: [difference()],
  }).ok, true);
});

test('zero drift has a stable empty fingerprint', () => {
  const summary = summarizeDriftDifferences([]);
  assert.equal(summary.count, 0);
  assert.match(summary.hash, /^[0-9a-f]{64}$/u);
});

test('a pending migration conflict cannot be reintroduced into historical drift', () => {
  const historicalDifferences = [difference()];
  const result = verifyDriftBaseline({
    baseline: approvedBaseline([...historicalDifferences, historicApproveSalaryRecordsDifference()]),
    projectRef: PROJECT,
    baselineThroughMigration: BOUNDARY,
    differences: historicalDifferences,
  });

  assert.equal(result.ok, false);
  assert.match(result.errors.join('\n'), /count|hash|entries/iu);
});

test('the approved post-remediation baseline preserves classified historical drift identity', () => {
  const baseline = JSON.parse(readFileSync(path.join(REPO_ROOT, 'supabase/baseline/production-drift-baseline.json'), 'utf8'));

  assert.equal(baseline.baseline_through_migration, '20260919235019');
  assert.equal(baseline.drift_count, 182);
  assert.equal(baseline.canonical_drift_hash, 'f9c46c6c02ba17e56739b34788a599ffa792c9b68b32ff0f8215a719214bd457');
  assert.equal(
    baseline.drift_entries.some((entry) => (
      entry.id === 'private|private.approve_salary_records(jsonb)'
      && entry.field === 'routine_body'
    )),
    false,
    'pending migration conflicts must not be absorbed into historical drift',
  );
  assert.equal(
    baseline.drift_entries.some((entry) => entry.id.includes('mirror_telegram_')),
    false,
    'T4 mirror routine ACL state must not be absorbed into historical drift',
  );
});

test('the approved security release excludes exactly the two reviewed transitions from historical drift', () => {
  const released = JSON.parse(readFileSync(path.join(REPO_ROOT, 'supabase/baseline/production-drift-baseline-20261021-postdeploy.json'), 'utf8'));
  const original = JSON.parse(readFileSync(path.join(REPO_ROOT, 'supabase/baseline/production-drift-baseline.json'), 'utf8'));
  const transitions = [
    ['public|user_permissions|unified_delete_policy|DELETE', 'using_expression'],
    ['private|private.is_internal_user()', 'routine_body'],
  ];
  assert.equal(released.drift_count, 180);
  assert.equal(released.canonical_drift_hash, 'd8a18f8c7b4eb2f9262e55e05a3f02ad6f42c60b6b3945c5217b5e7822c129d4');
  assert.deepEqual(released.drift_entries, original.drift_entries.filter(entry => (
    !transitions.some(([id, field]) => entry.id === id && entry.field === field)
  )));
  for (const [id, field] of transitions) {
    assert.equal(released.drift_entries.some(entry => entry.id === id && entry.field === field), false);
  }
});

test('the 20261027 permission-matrix release excludes exactly its nine reviewed entries from historical drift', () => {
  const policy = JSON.parse(readFileSync(path.join(REPO_ROOT, 'supabase/migration-policy.json'), 'utf8'));
  const baseline = JSON.parse(readFileSync(path.join(REPO_ROOT, policy.approvedHistoricalDriftBaseline), 'utf8'));
  const previous = JSON.parse(readFileSync(path.join(REPO_ROOT, 'supabase/baseline/production-drift-baseline-20261021-postdeploy.json'), 'utf8'));
  const removed = [
    // Approved pending-conflict transitions.
    ['private|private.assign_platform_account(uuid,uuid,date,text,uuid)', 'routine_body'],
    ['private|private.performance_dashboard_rpc_linter_impl(text,date)', 'routine_body'],
    ['private|private.replace_daily_orders_month_rpc(text,jsonb,text,text,uuid)', 'routine_body'],
    ['private|private.rider_profile_performance_rpc(uuid,text,date)', 'routine_body'],
    ['public|accrue_monthly_leave(date)', 'execute_acl'],
    ['public|capture_salary_month_snapshot(text)', 'routine_body'],
    ['public|dashboard_overview_rpc(text,date)', 'routine_body'],
    // The FOR ALL policy that 20261027120000 drops.
    ['public|maintenance_invoices|Admin/operations can manage maintenance_invoices|ALL', 'using_expression'],
    ['public|maintenance_invoices|Admin/operations can manage maintenance_invoices|ALL', 'check_expression'],
  ];
  const isRemoved = (entry) => removed.some(([id, field]) => entry.id === id && entry.field === field);
  assert.equal(baseline.baseline_through_migration, policy.immutableThrough);
  assert.equal(previous.drift_entries.filter(isRemoved).length, removed.length);
  assert.equal(baseline.drift_count, 171);
  assert.equal(baseline.canonical_drift_hash, '1dac0942ba5d0edf10c4861b66b66b350c93642f90381108e9de2b8679280b07');
  assert.deepEqual(baseline.drift_entries, previous.drift_entries.filter((entry) => !isRemoved(entry)));
});
