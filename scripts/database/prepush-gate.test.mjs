import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  listPendingLocalMigrations,
  parseCatalogQueryOutput,
  parseDryRunOutput,
  parseLintOutput,
  parseMigrationListOutput,
  REQUIRED_SQL_TESTS,
  resolvePendingMigrations,
  selectSqlTestsForPending,
  validateMigrationHistory,
} from './prepush-gate-lib.mjs';
import {
  buildOwnershipManifest,
  catalogComparisonOutcome,
  classifyLintIssues,
  compareWaslaCatalogs,
  loadOwnershipManifest,
  summarizeCatalogDifferences,
} from './prepush-ownership.mjs';
import { canonicalizeDriftDifference } from './drift-baseline.mjs';
import { attributePendingDifferences } from './prepush-pending-attribution.mjs';
import { scanSqlRisk } from './prepush-sql-risk.mjs';
import {
  classifyAppliedStateDifferences,
  determinePrepushExitCode,
} from './prepush-gate.mjs';
import { classifyPendingConflictAllowances } from './pending-conflict-allowance.mjs';

const ownership = buildOwnershipManifest({
  waslaOwnedSchemas: ['public', 'private', 'app_archive'],
  waslaOwnedPolicies: ['storage|objects|Wasla upload policy'],
  waslaOwnedTriggers: ['auth|users|on_auth_user_created'],
});

const PENDING_CONFLICT_TARGET = {
  section: 'routines',
  id: 'private|private.approve_salary_records(jsonb)',
  kind: 'field',
  field: 'routine_body',
};
const PENDING_BATCH = {
  versions: ['20260828132424', '20260828213540', '20260828225307'],
  digest: '7'.repeat(64),
  files: [
    {
      version: '20260828132424',
      filename: '20260828132424_p0_b6_salary_payment_integrity.sql',
      contentDigest: 'a'.repeat(64),
    },
    {
      version: '20260828213540',
      filename: '20260828213540_p0_b7_employer_banking_access.sql',
      contentDigest: 'b'.repeat(64),
    },
    {
      version: '20260828225307',
      filename: '20260828225307_p0_payroll_authority_permissions.sql',
      contentDigest: 'c'.repeat(64),
    },
  ],
};
const PENDING_CONFLICT = {
  ...PENDING_CONFLICT_TARGET,
  local: 'future authoritative routine body',
  remote: 'August production hotfix routine body',
};
const HISTORICAL_BOUNDARY = {
  ...PENDING_CONFLICT_TARGET,
  local: 'immutable boundary routine body',
  remote: 'August production hotfix routine body',
};
const PENDING_CONFLICT_CANONICAL = canonicalizeDriftDifference(PENDING_CONFLICT);
const HISTORICAL_BOUNDARY_CANONICAL = canonicalizeDriftDifference(HISTORICAL_BOUNDARY);

function exactPendingConflictAllowance(overrides = {}) {
  return {
    classification: 'APPROVED_PENDING_MIGRATION_CONFLICT',
    projectRef: 'plxpehtkabmfkdlgjyin',
    immutableThrough: '20260821142623',
    section: PENDING_CONFLICT_CANONICAL.section,
    id: PENDING_CONFLICT_CANONICAL.id,
    kind: PENDING_CONFLICT_CANONICAL.kind,
    field: PENDING_CONFLICT_CANONICAL.field,
    historicalBoundaryFingerprint: HISTORICAL_BOUNDARY_CANONICAL.local_fingerprint,
    actualBeforeFingerprint: PENDING_CONFLICT_CANONICAL.remote_fingerprint,
    futureAfterFingerprint: PENDING_CONFLICT_CANONICAL.local_fingerprint,
    targetMigration: PENDING_BATCH.files.at(-1).filename,
    targetMigrationContentDigest: PENDING_BATCH.files.at(-1).contentDigest,
    batchFiles: PENDING_BATCH.files.map(({ version, filename, contentDigest }) => ({
      version,
      filename,
      contentDigest,
    })),
    batchDigest: PENDING_BATCH.digest,
    reason: 'Reviewed exact production hotfix to future payroll migration transition.',
    ...overrides,
  };
}

function classifyAllowance({
  allowance = exactPendingConflictAllowance(),
  conflict = PENDING_CONFLICT,
  pendingBatch = PENDING_BATCH,
  projectRef = 'plxpehtkabmfkdlgjyin',
  immutableThrough = '20260821142623',
  historicalDifferences = [HISTORICAL_BOUNDARY],
} = {}) {
  return classifyPendingConflictAllowances({
    policy: { pendingConflictAllowances: [allowance] },
    projectRef,
    immutableThrough,
    pendingBatch,
    conflicts: [conflict],
    historicalDifferences,
  });
}

test('pending conflict allowance accepts only the exact reviewed transition', () => {
  const classified = classifyAllowance();

  assert.equal(classified.approved.length, 1);
  assert.equal(classified.unapproved.length, 0);
  assert.equal(classified.approved[0].classification, 'APPROVED_PENDING_MIGRATION_CONFLICT');
  assert.equal(classified.approved[0].targetMigration, PENDING_BATCH.files.at(-1).filename);
  assert.equal(classified.approved[0].batchDigest, PENDING_BATCH.digest);
});

test('pending conflict allowance fails closed for every changed release binding', () => {
  const mutations = [
    ['wrong project', { projectRef: 'different-project-ref' }],
    ['wrong immutable boundary', { immutableThrough: '20260821142624' }],
    ['wrong section', { section: 'tables' }],
    ['wrong object', { id: 'private|different_function(jsonb)' }],
    ['wrong property', { field: 'execute_acl' }],
    ['wrong historical fingerprint', { historicalBoundaryFingerprint: 'd'.repeat(64) }],
    ['wrong Production fingerprint', { actualBeforeFingerprint: 'e'.repeat(64) }],
    ['wrong future fingerprint', { futureAfterFingerprint: 'f'.repeat(64) }],
    ['wrong target migration', { targetMigration: '20260828233000_p0_qiwa_contract_value.sql' }],
    ['wrong target migration body digest', { targetMigrationContentDigest: 'd'.repeat(64) }],
    ['wrong batch digest', { batchDigest: 'e'.repeat(64) }],
    ['wrong batch order', { batchFiles: [...exactPendingConflictAllowance().batchFiles].reverse() }],
    ['extra migration', {
      batchFiles: [
        ...exactPendingConflictAllowance().batchFiles,
        { version: '20260829151100', filename: '20260829151100_extra.sql', contentDigest: 'd'.repeat(64) },
      ],
    }],
    ['missing target migration from current batch', {}, {
      files: PENDING_BATCH.files.slice(0, -1),
      versions: PENDING_BATCH.versions.slice(0, -1),
    }],
  ];

  for (const [label, allowanceChanges, batchChanges] of mutations) {
    const classified = classifyAllowance({
      allowance: exactPendingConflictAllowance(allowanceChanges),
      pendingBatch: { ...PENDING_BATCH, ...batchChanges },
    });
    assert.equal(classified.approved.length, 0, `${label} must not be approved`);
    assert.equal(classified.unapproved.length, 1, `${label} must remain blocking`);
  }
});

test('an exact allowance cannot hide a second or unrelated pending conflict', () => {
  const unrelatedConflict = {
    section: 'tables',
    id: 'public|unrelated_table',
    kind: 'remote-missing',
    local: 'future table',
    remote: null,
  };
  const classified = classifyPendingConflictAllowances({
    policy: { pendingConflictAllowances: [exactPendingConflictAllowance()] },
    projectRef: 'plxpehtkabmfkdlgjyin',
    immutableThrough: '20260821142623',
    pendingBatch: PENDING_BATCH,
    conflicts: [PENDING_CONFLICT, unrelatedConflict],
    historicalDifferences: [HISTORICAL_BOUNDARY],
  });

  assert.equal(classified.approved.length, 1);
  assert.equal(classified.unapproved.length, 1);
  assert.equal(classified.unapproved[0].id, unrelatedConflict.id);
});

test('the allowance is dormant once there is no pending conflict to approve', () => {
  const classified = classifyPendingConflictAllowances({
    policy: { pendingConflictAllowances: [exactPendingConflictAllowance()] },
    projectRef: 'plxpehtkabmfkdlgjyin',
    immutableThrough: '20260821142623',
    pendingBatch: { versions: [], digest: '0'.repeat(64), files: [] },
    conflicts: [],
    historicalDifferences: [],
  });

  assert.deepEqual(classified, { approved: [], unapproved: [] });
});

test('applied-state exceptions accept only the exact reviewed T4 metadata fingerprint', () => {
  const difference = {
    section: 'routines',
    id: 'public|mirror_telegram_campaign_delivery()',
    kind: 'field',
    field: 'execute_acl',
    local: { replay: 'owner-default' },
    remote: { production: 'explicit-execute' },
  };
  const canonical = canonicalizeDriftDifference(difference);
  const exception = {
    throughMigration: '20260821142623',
    classification: 'EXPECTED_T4_APPLIED_STATE',
    ...canonical,
    reason: 'reviewed T4 ACL normalization',
  };
  const accepted = classifyAppliedStateDifferences({
    policy: { immutableThrough: '20260821142623', appliedStateExceptions: [exception] },
    differences: [difference],
  });
  assert.equal(accepted.accepted.length, 1);
  assert.equal(accepted.unexplained.length, 0);

  const rejected = classifyAppliedStateDifferences({
    policy: { immutableThrough: '20260821142623', appliedStateExceptions: [exception] },
    differences: [{ ...difference, remote: { production: 'changed' } }],
  });
  assert.equal(rejected.accepted.length, 0, 'different observed ACL values must remain unexplained');
  assert.equal(rejected.unexplained.length, 1);
});

test('parseMigrationListOutput reads local and remote columns', () => {
  const rows = parseMigrationListOutput(`
        LOCAL      │ REMOTE         │ TIME (UTC)
  ─────────────────┼────────────────┼──────────────
   20260813140000 │ 20260813140000 │ 2026-08-13
   20260813150000 │                │ 2026-08-13
  `);
  assert.deepEqual(rows, [
    { local: '20260813140000', remote: '20260813140000' },
    { local: '20260813150000', remote: null },
  ]);
});

test('parseMigrationListOutput reads the current Linux CLI table format', () => {
  // Production regression 2026-09-12: agent-formatted CLI output uses ASCII
  // separators and wraps migration versions in Markdown backticks.
  const rows = parseMigrationListOutput(`
   Local            | Remote           | Time (UTC)
  ------------------|------------------|-----------------------
   \`20260907095515\` | \`20260907095515\` | \`2026-09-07 09:55:15\`
   \`20260912090000\` | \` \`              | \`2026-09-12 09:00:00\`
  `);
  assert.deepEqual(rows, [
    { local: '20260907095515', remote: '20260907095515' },
    { local: '20260912090000', remote: null },
  ]);
});

test('parseMigrationListOutput reads the current Supabase CLI JSON format', () => {
  const rows = parseMigrationListOutput(JSON.stringify({
    migrations: [
      { local: '20260813140000', remote: '20260813140000', time: '2026-08-13' },
      { local: '20260813150000', remote: null, time: '2026-08-13' },
    ],
  }));
  assert.deepEqual(rows, [
    { local: '20260813140000', remote: '20260813140000' },
    { local: '20260813150000', remote: null },
  ]);
});

test('validateMigrationHistory rejects remote-only versions', () => {
  const result = validateMigrationHistory(
    [{ local: '20260813150000', remote: '20260813160000' }],
    { localVersions: ['20260813150000'] },
  );
  assert.equal(result.ok, false);
  assert.match(result.errors.join('\n'), /Remote migration 20260813160000/u);
});

test('parseDryRunOutput extracts pending migration filenames', () => {
  const parsed = parseDryRunOutput(`
DRY RUN: migrations will *not* be pushed to the database.
Would push these migrations:
 • 20260813160000_add_widget.sql
  `);
  assert.deepEqual(parsed.pending, ['20260813160000_add_widget.sql']);
});

test('resolvePendingMigrations requires dry-run and local pending to match', () => {
  const resolved = resolvePendingMigrations({
    dryRunPending: ['20260813160000_add_widget.sql'],
    localPendingFilenames: ['20260813170000_other.sql'],
    migrationsDirectory: 'supabase/migrations',
  });
  assert.equal(resolved.consistent, false);
  assert.ok(resolved.errors.length > 0);
});

test('validateMigrationHistory fails closed when linked history cannot be parsed', () => {
  const result = validateMigrationHistory([], {
    localVersions: ['20260813150000'],
  });
  assert.equal(result.ok, false);
  assert.match(result.errors.join('\n'), /no migration rows were parsed/iu);
});

test('parseCatalogQueryOutput extracts the catalog returned by supabase db query', () => {
  const catalog = parseCatalogQueryOutput(`
    {"boundary":"fingerprint","rows":[{"catalog":{"relations":[{"relation_name":"employees"}]}}]}
    Initialising login role...
  `);
  assert.deepEqual(catalog, { relations: [{ relation_name: 'employees' }] });
});

test('parseCatalogQueryOutput rejects a response without a catalog row', () => {
  assert.throws(() => parseCatalogQueryOutput('{"rows":[]}'), /catalog row/u);
});

test('parseLintOutput preserves structured lint ownership evidence', () => {
  const parsed = parseLintOutput(JSON.stringify({
    results: [{
      function: 'extensions.index_advisor',
      issues: [{ level: 'error', message: 'function hypopg_reset() does not exist' }],
    }],
  }));
  assert.deepEqual(parsed.issues, [{
    function: 'extensions.index_advisor',
    level: 'error',
    message: 'function hypopg_reset() does not exist',
  }]);
});

test('resolvePendingMigrations rejects an unparseable empty dry-run when local migrations are pending', () => {
  const resolved = resolvePendingMigrations({
    dryRunPending: [],
    localPendingFilenames: ['20260813160000_add_widget.sql'],
    migrationsDirectory: 'supabase/migrations',
  });
  assert.equal(resolved.consistent, false);
  assert.match(resolved.errors.join('\n'), /did not report pending migration/u);
});

test('selectSqlTestsForPending matches domain keywords inside snake_case filenames', () => {
  const activity = selectSqlTestsForPending(['20261005211219_restore_business_activity_audit.sql']);
  assert.ok(activity.includes('business_activity_audit.test.sql'));
  assert.ok(activity.includes('reconciliation_baseline.test.sql'));
  // Regression: these rules previously used \b anchors, and because `_` is a
  // word character they never fired for real migration filenames — the
  // sensitive-domain suites were silently skipped on every push.
  const salary = selectSqlTestsForPending(['20260324200000_salary_engine_rpc.sql']);
  assert.ok(salary.includes('rls_financial_integrity.test.sql'));
  assert.ok(salary.includes('target_bonus_once_per_month.test.sql'));

  const telegram = selectSqlTestsForPending(['20260801013156_telegram_rider_self_service.sql']);
  assert.ok(telegram.includes('absconded_telegram_status.test.sql'));

  const bonus = selectSqlTestsForPending(['20260816121000_target_bonus_once_per_employee_month.sql']);
  assert.ok(bonus.includes('target_bonus_once_per_month.test.sql'));

  const drift = selectSqlTestsForPending(['20260816120000_reconcile_production_drift_batch_a.sql']);
  assert.ok(drift.includes('target_bonus_once_per_month.test.sql'));

  const appTargets = selectSqlTestsForPending([
    '20260903113612_fix_service_role_app_targets_acl.sql',
  ]);
  assert.ok(appTargets.includes('production_table_acl_hardening.test.sql'));

  const publicSystemSettings = selectSqlTestsForPending([
    '20260912090000_grant_anon_public_system_settings_columns.sql',
  ]);
  assert.ok(publicSystemSettings.includes('production_table_acl_hardening.test.sql'));

  // The always-on core suites are still present for an unrelated migration.
  for (const required of REQUIRED_SQL_TESTS) {
    assert.ok(selectSqlTestsForPending(['20260101000000_add_widget.sql']).includes(required));
  }
});

test('scanSqlRisk classifies destructive statements as HIGH', () => {
  const result = scanSqlRisk('DROP TABLE public.widgets;');
  assert.equal(result.overall, 'HIGH');
  assert.match(result.findings[0].label, /DROP TABLE/u);
});

test('scanSqlRisk classifies bounded and unbounded UPDATE as HIGH while ignoring comments and strings', () => {
  assert.equal(scanSqlRisk('UPDATE public.widgets SET enabled = false;').overall, 'HIGH');
  assert.equal(scanSqlRisk('UPDATE public.widgets SET enabled = false WHERE id = 1;').overall, 'HIGH');
  assert.equal(scanSqlRisk('-- UPDATE public.widgets SET enabled = false;\nSELECT 1;').overall, 'LOW');
  assert.equal(scanSqlRisk("SELECT 'UPDATE public.widgets SET enabled = false';").overall, 'LOW');
});

test('HIGH risk remains blocked normally but is reachable through the governed deployment flow', () => {
  const report = { failures: [], reviewRequired: true, linked: { verified: true } };
  assert.equal(determinePrepushExitCode(report), 1);
  assert.equal(determinePrepushExitCode(report, { allowHighRisk: true }), 0);
  assert.equal(determinePrepushExitCode({ ...report, failures: ['real failure'] }, { allowHighRisk: true }), 1);
});

test('the known pending salary-approval conflict remains visible and blocking', () => {
  const target = {
    section: 'routines',
    id: 'private|private.approve_salary_records(jsonb)',
    kind: 'field',
    field: 'routine_body',
  };
  const attribution = attributePendingDifferences({
    materialDifferences: [{ ...target, local: 'PENDING MIGRATION BODY', remote: 'PRODUCTION HOTFIX BODY' }],
    pendingEffects: [{ ...target, local: 'PENDING MIGRATION BODY', remote: 'PRE-MIGRATION BODY' }],
    preStateDrift: [target],
  });

  assert.equal(attribution.conflicts.length, 1);
  assert.equal(attribution.conflicts[0].id, target.id);
  assert.equal(attribution.expected.length, 0);
  assert.equal(determinePrepushExitCode({
    failures: ['T4 migration conflicts detected (1); historical drift baselines cannot authorize conflicts.'],
    reviewRequired: true,
    linked: { verified: true },
  }, { allowHighRisk: true }), 1);
});

test('scanSqlRisk flags replaced functions and requires review for security-definer functions', () => {
  const replaced = scanSqlRisk('CREATE OR REPLACE FUNCTION public.widget_count() RETURNS integer LANGUAGE sql AS $$ SELECT 1 $$;');
  assert.equal(replaced.overall, 'MEDIUM');
  assert.match(replaced.findings[0].label, /CREATE OR REPLACE FUNCTION/u);

  const privileged = scanSqlRisk('CREATE FUNCTION public.widget_count() RETURNS integer LANGUAGE sql SECURITY DEFINER AS $$ SELECT 1 $$;');
  assert.equal(privileged.overall, 'HIGH');
  assert.match(privileged.findings.map((item) => item.label).join('\n'), /SECURITY DEFINER/u);
});

test('listPendingLocalMigrations only returns versions newer than immutableThrough', () => {
  const cutoff = '20260813150000';
  const pending = listPendingLocalMigrations('supabase/migrations', cutoff);

  // Anything reported as pending must be strictly newer than the cutoff.
  for (const filename of pending) {
    assert.ok(
      filename.slice(0, 14) > cutoff,
      `${filename} is not newer than the immutable cutoff ${cutoff}`,
    );
  }

  // The cutoff migration itself is applied history, never pending.
  assert.ok(
    !pending.some((filename) => filename.startsWith(cutoff)),
    'the immutable cutoff migration must not be reported as pending',
  );

  // Guard against the filter silently returning nothing: with no cutoff every
  // migration is pending, so the real cutoff must exclude strictly more.
  const all = listPendingLocalMigrations('supabase/migrations', '00000000000000');
  assert.ok(
    all.length > pending.length,
    'the immutable cutoff must exclude applied migrations',
  );
});

test('classifyLintIssues reports extension findings separately from Wasla lint failures', () => {
  const result = classifyLintIssues(
    [
      { function: 'extensions.index_advisor', level: 'error', message: 'missing function' },
      { function: 'public.calculate_salary', level: 'error', message: 'bad function' },
    ],
    ownership,
  );
  assert.equal(result.wasla.length, 1);
  assert.equal(result.external.length, 1);
  assert.equal(result.unknown.length, 0);
});

test('classifyLintIssues fails closed when an object ownership cannot be established', () => {
  const result = classifyLintIssues(
    [{ function: 'custom_schema.untracked_function', level: 'error', message: 'unknown' }],
    ownership,
  );
  assert.equal(result.unknown.length, 1);
});

test('compareWaslaCatalogs recognizes documented and local-runtime platform schemas', () => {
  const result = compareWaslaCatalogs(
    { observed_schemas: [
      { schema_name: 'cron', extension_name: null },
      { schema_name: '_realtime', extension_name: null },
      { schema_name: 'net', extension_name: null },
    ] },
    { observed_schemas: [{ schema_name: 'cron', extension_name: null }] },
    buildOwnershipManifest(),
  );
  assert.equal(result.unknown.length, 0);
});

test('compareWaslaCatalogs fails closed for an unregistered remote-only policy in a platform schema', () => {
  const result = compareWaslaCatalogs(
    { policies: [] },
    { policies: [{ schema_name: 'storage', relation_name: 'objects', policy_name: 'unregistered policy', command: 'SELECT' }] },
    ownership,
  );
  assert.equal(result.external.length, 0);
  assert.equal(result.unknown.length, 1);
});

test('compareWaslaCatalogs treats a registry-owned storage policy as Wasla material drift', () => {
  const result = compareWaslaCatalogs(
    { policies: [{ schema_name: 'storage', relation_name: 'objects', policy_name: 'Wasla upload policy', command: 'INSERT' }] },
    { policies: [] },
    ownership,
  );
  assert.equal(result.material.length, 1);
  assert.equal(result.unknown.length, 0);
});

test('compareWaslaCatalogs classifies Supabase bucket protection triggers as platform managed', () => {
  const result = compareWaslaCatalogs(
    { triggers: [] },
    {
      triggers: [
        {
          schema_name: 'storage',
          relation_name: 'buckets',
          trigger_name: 'protect_bucket_control_insert',
        },
        {
          schema_name: 'storage',
          relation_name: 'buckets',
          trigger_name: 'protect_bucket_control_update',
        },
        {
          schema_name: 'storage',
          relation_name: 'buckets',
          trigger_name: 'protect_bucket_control_update_role',
        },
      ],
    },
    ownership,
  );

  assert.equal(result.external.length, 3);
  assert.equal(result.unknown.length, 0);
  assert.ok(result.external.every((entry) => entry.ownership === 'SUPABASE_MANAGED'));
});

test('compareWaslaCatalogs classifies Supabase bucket lifecycle and versioning triggers as platform managed', () => {
  const result = compareWaslaCatalogs(
    { triggers: [] },
    {
      triggers: [
        'enforce_versioning_status_transition',
        'protect_active_lifecycle_states',
        'wake_lifecycle_on_policy_write',
        'wake_lifecycle_on_versioning_enable',
      ].map((trigger_name) => ({ schema_name: 'storage', relation_name: 'buckets', trigger_name })),
    },
    ownership,
  );

  assert.equal(result.external.length, 4);
  assert.equal(result.unknown.length, 0);
  assert.ok(result.external.every((entry) => entry.ownership === 'SUPABASE_MANAGED'));
});

test('compareWaslaCatalogs classifies Supabase storage delete-protection triggers as platform managed', () => {
  const result = compareWaslaCatalogs(
    { triggers: [] },
    {
      triggers: [
        { schema_name: 'storage', relation_name: 'buckets', trigger_name: 'enforce_bucket_name_length_trigger' },
        { schema_name: 'storage', relation_name: 'buckets', trigger_name: 'protect_buckets_delete' },
        { schema_name: 'storage', relation_name: 'objects', trigger_name: 'protect_objects_delete' },
        { schema_name: 'storage', relation_name: 'objects', trigger_name: 'update_objects_updated_at' },
      ],
    },
    ownership,
  );

  assert.equal(result.external.length, 4);
  assert.equal(result.unknown.length, 0);
  assert.ok(result.external.every((entry) => entry.ownership === 'SUPABASE_MANAGED'));
});

test('compareWaslaCatalogs still rejects an unregistered trigger in a platform schema', () => {
  const result = compareWaslaCatalogs(
    { triggers: [] },
    {
      triggers: [{
        schema_name: 'storage',
        relation_name: 'buckets',
        trigger_name: 'unexpected_trigger',
      }],
    },
    ownership,
  );

  assert.equal(result.external.length, 0);
  assert.equal(result.unknown.length, 1);
});

test('baseline ownership registry includes the unified Wasla storage policies', () => {
  const manifest = loadOwnershipManifest(process.cwd());
  for (const policyName of [
    'unified_delete_policy',
    'unified_insert_policy',
    'unified_select_policy',
    'unified_update_policy',
  ]) {
    assert.equal(
      manifest.waslaOwnedPolicies.has(`storage|objects|${policyName}`),
      true,
      `${policyName} must be owned by Wasla`,
    );
  }
});

test('trigger registry records only the migration-proven audit/admin-log removals as intentionally dropped', () => {
  const registry = JSON.parse(readFileSync('supabase/baseline/registry_triggers.json', 'utf8'));
  const entries = Object.values(registry);
  const intentionallyDropped = new Set([
    'audit_employees', 'audit_advances', 'audit_salary_records', 'audit_attendance',
    'audit_daily_orders', 'audit_vehicles', 'audit_vehicle_assignments', 'audit_apps',
    'audit_user_roles', 'audit_system_settings', 'trg_employees_admin_log',
    'trg_daily_orders_admin_log', 'trg_attendance_admin_log', 'trg_advances_admin_log',
    'trg_advance_installments_admin_log', 'trg_external_deductions_admin_log',
    'trg_salary_records_admin_log', 'trg_pl_records_admin_log', 'trg_user_roles_admin_log',
    'audit_treasury_transactions', 'audit_treasury_accounts', 'audit_treasury_categories',
    'audit_maintenance_logs', 'audit_spare_parts', 'audit_external_deductions',
    'audit_employee_wallet_transactions',
  ]);
  assert.equal(entries.filter((entry) => entry.status === 'INTENTIONALLY_DROPPED').length, 26);
  assert.equal(entries.filter((entry) => entry.status === 'ACTIVE').length, 61);
  assert.equal(entries.filter((entry) => entry.status === 'REPLACED').length, 0);
  assert.equal(entries.filter((entry) => entry.status === 'UNKNOWN').length, 0);
  assert.equal(
    entries.find((entry) => entry.name === 'telegram_rider_requests_updated_at')?.status,
    'ACTIVE',
  );
  for (const entry of entries) {
    if (intentionallyDropped.has(entry.name)) {
      assert.equal(entry.status, 'INTENTIONALLY_DROPPED', `${entry.name} must be dropped`);
    }
  }
  assert.equal(
    entries.find((entry) => entry.name === 'trg_advances_set_audit_columns')?.status,
    'ACTIVE',
    'audit-column trigger remains active',
  );
});

test('catalogComparisonOutcome reports unknown ownership and material drift together', () => {
  const outcome = catalogComparisonOutcome({
    material: [{ id: 'public|employees' }],
    unknown: [{ id: 'storage|objects|unregistered' }],
  });
  assert.equal(outcome.status, 'UNVERIFIED');
  assert.equal(outcome.failures.length, 2);
  assert.match(outcome.failures.join('\n'), /unknown ownership/iu);
  assert.match(outcome.failures.join('\n'), /Wasla-owned schema drift/iu);
});

test('compareWaslaCatalogs treats an RLS semantic difference as material drift', () => {
  const result = compareWaslaCatalogs(
    { relations: [{ schema_name: 'public', relation_name: 'employees', relation_kind: 'r', row_security: true }] },
    { relations: [{ schema_name: 'public', relation_name: 'employees', relation_kind: 'r', row_security: false }] },
    ownership,
  );
  assert.equal(result.material.length, 1);
});

test('compareWaslaCatalogs treats anon and authenticated grants as material drift', () => {
  const result = compareWaslaCatalogs(
    { grants: [{ schema_name: 'public', relation_name: 'employees', grantee: 'authenticated', privilege_type: 'SELECT' }] },
    { grants: [{ schema_name: 'public', relation_name: 'employees', grantee: 'anon', privilege_type: 'SELECT' }] },
    ownership,
  );
  assert.equal(result.material.length, 2);
});

test('summarizeCatalogDifferences groups grants by schema, grantee, privilege, and side', () => {
  const summary = summarizeCatalogDifferences([
    {
      section: 'grants',
      id: 'public|employees|authenticated|SELECT',
      kind: 'remote-missing',
      local: { schema_name: 'public', grantee: 'authenticated', privilege_type: 'SELECT' },
      remote: null,
    },
    {
      section: 'grants',
      id: 'public|employees|anon|INSERT',
      kind: 'remote-only',
      local: null,
      remote: { schema_name: 'public', grantee: 'anon', privilege_type: 'INSERT' },
    },
    { section: 'policies', id: 'public|employees|read|SELECT', kind: 'field' },
  ]);
  assert.deepEqual(summary.bySection, { grants: 2, policies: 1 });
  assert.deepEqual(summary.grants, [
    { schema: 'public', grantee: 'anon', privilege: 'INSERT', side: 'remote-only', count: 1 },
    { schema: 'public', grantee: 'authenticated', privilege: 'SELECT', side: 'baseline-only', count: 1 },
  ]);
});

test('compareWaslaCatalogs treats SECURITY DEFINER differences as material drift', () => {
  const result = compareWaslaCatalogs(
    { routines: [{ schema_name: 'private', identity: 'private.payroll()', security_definer: true, definition: 'SELECT 1' }] },
    { routines: [{ schema_name: 'private', identity: 'private.payroll()', security_definer: false, definition: 'SELECT 1' }] },
    ownership,
  );
  assert.equal(result.material.length, 1);
});

test('compareWaslaCatalogs normalizes line-ending-only routine definitions', () => {
  const result = compareWaslaCatalogs(
    { routines: [{ schema_name: 'private', identity: 'private.payroll()', security_definer: true, definition: 'SELECT 1\r\n' }] },
    { routines: [{ schema_name: 'private', identity: 'private.payroll()', security_definer: true, definition: 'SELECT 1\n' }] },
    ownership,
  );
  assert.equal(result.material.length, 0);
  assert.equal(result.normalized.length, 1);
});

test('compareWaslaCatalogs ignores instance-local policy OID nodes when canonical expressions match', () => {
  const result = compareWaslaCatalogs(
    { policies: [{ schema_name: 'public', relation_name: 'employees', policy_name: 'read', command: 'SELECT', using_expression: 'is_active_user(auth.uid())', using_expression_canonical: 'is_active_user(auth.uid())', using_expression_node: '{FUNCEXPR :funcid 42}' }] },
    { policies: [{ schema_name: 'public', relation_name: 'employees', policy_name: 'read', command: 'SELECT', using_expression: 'public.is_active_user(auth.uid())', using_expression_canonical: 'is_active_user(auth.uid())', using_expression_node: '{FUNCEXPR :funcid 99}' }] },
    ownership,
  );
  assert.equal(result.material.length, 0);
  assert.equal(result.normalized.length, 1);
});

test('compareWaslaCatalogs treats a changed policy parse tree as material even when display SQL matches', () => {
  const result = compareWaslaCatalogs(
    { policies: [{ schema_name: 'public', relation_name: 'employees', policy_name: 'read', command: 'SELECT', using_expression: 'is_active_user(auth.uid())', using_expression_canonical: 'is_active_user(auth.uid())' }] },
    { policies: [{ schema_name: 'public', relation_name: 'employees', policy_name: 'read', command: 'SELECT', using_expression: 'is_active_user(auth.uid())', using_expression_canonical: 'is_admin(auth.uid())' }] },
    ownership,
  );
  assert.equal(result.material.length, 1);
  assert.equal(result.normalized.length, 0);
});

test('compareWaslaCatalogs does not normalize different policy logic', () => {
  const result = compareWaslaCatalogs(
    { policies: [{ schema_name: 'public', relation_name: 'employees', policy_name: 'read', command: 'SELECT', using_expression: 'is_active_user(auth.uid())', using_expression_node: '{FUNCEXPR :funcid 42}' }] },
    { policies: [{ schema_name: 'public', relation_name: 'employees', policy_name: 'read', command: 'SELECT', using_expression: 'is_admin(auth.uid())', using_expression_node: '{FUNCEXPR :funcid 99}' }] },
    ownership,
  );
  assert.equal(result.material.length, 1);
});

test('policy qualification is normalized only when referenced function identity is proven', () => {
  const base = {
    schema_name: 'public', relation_name: 'employees', policy_name: 'Employees read',
    permissive: 'PERMISSIVE', roles: ['authenticated'], command: 'SELECT',
    check_expression: null, check_expression_canonical: null,
    referenced_functions: ['private.is_active_user(uuid)'],
  };
  const local = {
    ...base,
    using_expression: 'is_active_user(auth.uid())',
    using_expression_canonical: 'is_active_user(auth.uid())',
  };
  const remote = {
    ...base,
    using_expression: 'private.is_active_user(auth.uid())',
    using_expression_canonical: 'private.is_active_user(auth.uid())',
  };
  const equivalent = compareSection('policies', local, remote);
  assert.equal(equivalent.material.length, 0);
  assert.equal(equivalent.normalized[0].kind, 'policy-proven-qualification');

  const changedIdentity = compareSection(
    'policies',
    local,
    { ...remote, referenced_functions: ['public.is_active_user(uuid)'] },
  );
  assert.ok(changedIdentity.material.length > 0);
});

function compareSection(section, localEntry, remoteEntry) {
  return compareWaslaCatalogs(
    { [section]: [localEntry] },
    { [section]: [remoteEntry] },
    ownership,
  );
}

test('column identity ignores ordinal position but preserves real column metadata drift', () => {
  const base = {
    schema_name: 'public', relation_name: 'employees', column_name: 'status',
    ordinal_position: 4, data_type: 'text', not_null: true,
    default_expression: "'active'::text", generated_kind: '', identity_kind: '',
    collation: 'pg_catalog.default',
  };
  const reordered = compareSection('columns', base, { ...base, ordinal_position: 9 });
  assert.equal(reordered.material.length, 0);
  assert.equal(reordered.normalized.length, 1);

  for (const [field, value] of [
    ['data_type', 'employee_status'],
    ['default_expression', "'inactive'::text"],
    ['not_null', false],
    ['collation', 'public.ar_sa'],
  ]) {
    const changed = compareSection('columns', base, { ...base, [field]: value });
    assert.equal(changed.material.length, 1, `${field} must remain material`);
  }
});

function indexEntry(indexName, overrides = {}) {
  return {
    schema_name: 'public', relation_name: 'employees', index_name: indexName,
    indisunique: false, access_method: 'btree', key_expressions: ['lower(email)'],
    include_expressions: ['id'], predicate: 'is_active',
    operator_classes: ['pg_catalog.text_ops'], ...overrides,
  };
}

test('semantic index matching ignores names but detects real key, predicate, and uniqueness drift', () => {
  const equivalent = compareSection('indexes', indexEntry('employees_email_a'), indexEntry('employees_email_b'));
  assert.equal(equivalent.material.length, 0);
  assert.equal(equivalent.normalized.length, 1);

  for (const overrides of [
    { indisunique: true },
    { key_expressions: ['email'] },
    { predicate: 'is_active AND email IS NOT NULL' },
  ]) {
    const changed = compareSection('indexes', indexEntry('employees_email'), indexEntry('employees_email', overrides));
    assert.ok(changed.material.length > 0);
  }
});

test('semantic named sections report each presence difference exactly once', () => {
  const comparison = compareWaslaCatalogs(
    { indexes: [] },
    { indexes: [indexEntry('employees_email')] },
    ownership,
  );
  assert.equal(comparison.material.length, 1);
  assert.equal(comparison.material[0].kind, 'remote-only');
});

function constraintEntry(name, overrides = {}) {
  return {
    schema_name: 'public', relation_name: 'employees', constraint_name: name,
    constraint_type: 'f', definition: 'FOREIGN KEY (manager_id) REFERENCES employees(id) ON DELETE SET NULL',
    deferrable: false, initially_deferred: false, validated: true, ...overrides,
  };
}

test('semantic constraint matching ignores names but preserves FK, CHECK, and UNIQUE behavior', () => {
  const equivalent = compareSection('constraints', constraintEntry('employees_manager_fkey'), constraintEntry('employees_manager_fkey1'));
  assert.equal(equivalent.material.length, 0);
  assert.equal(equivalent.normalized.length, 1);

  for (const overrides of [
    { definition: 'FOREIGN KEY (manager_id) REFERENCES employees(id) ON DELETE CASCADE' },
    { constraint_type: 'c', definition: 'CHECK (salary >= 0)' },
    { constraint_type: 'u', definition: 'UNIQUE (email)' },
  ]) {
    const changed = compareSection('constraints', constraintEntry('employees_integrity'), constraintEntry('employees_integrity', overrides));
    assert.ok(changed.material.length > 0);
  }
});

test('CHECK comparison treats ANY literal-array order as set semantics but preserves membership', () => {
  const local = constraintEntry('roles_title_check', {
    constraint_type: 'c',
    definition: "CHECK (title = ANY (ARRAY['admin'::text, 'viewer'::text, 'operations'::text]))",
  });
  const reordered = constraintEntry('roles_title_check', {
    constraint_type: 'c',
    definition: "CHECK (title = ANY (ARRAY['operations'::text, 'admin'::text, 'viewer'::text]))",
  });
  const changed = constraintEntry('roles_title_check', {
    constraint_type: 'c',
    definition: "CHECK (title = ANY (ARRAY['admin'::text, 'finance'::text, 'viewer'::text]))",
  });

  assert.equal(compareSection('constraints', local, reordered).material.length, 0);
  assert.equal(compareSection('constraints', local, reordered).normalized.length, 1);
  assert.equal(compareSection('constraints', local, changed).material.length, 1);
});

function routineEntry(overrides = {}) {
  return {
    schema_name: 'private', identity: 'private.payroll(uuid)',
    routine_kind: 'f', routine_body: 'BEGIN\n  RETURN 1;\nEND;',
    security_definer: true, config: ['search_path=pg_catalog, private'],
    owner: 'postgres', execute_acl: [{ grantee: 'service_role', privilege: 'EXECUTE', grantable: false }],
    volatility: 'v', strict: false, parallel: 'u', leakproof: false,
    language: 'plpgsql', return_type: 'integer', arguments: 'employee_id uuid',
    ...overrides,
  };
}

test('routine comparison ignores comments only and fails closed for security metadata changes', () => {
  const commentsOnly = compareSection(
    'routines',
    routineEntry({ routine_body: 'BEGIN /* audit note */ RETURN 1; END;' }),
    routineEntry({ routine_body: 'BEGIN -- audit note\n RETURN 1; END;' }),
  );
  assert.equal(commentsOnly.material.length, 0);
  assert.equal(commentsOnly.normalized.length, 1);

  for (const [field, value] of [
    ['security_definer', false],
    ['execute_acl', [{ grantee: 'authenticated', privilege: 'EXECUTE', grantable: false }]],
    ['owner', 'app_owner'],
    ['config', ['search_path=public']],
    ['strict', true],
    ['parallel', 's'],
    ['volatility', 's'],
    ['leakproof', true],
    ['language', 'sql'],
    ['return_type', 'text'],
  ]) {
    const changed = compareSection('routines', routineEntry(), routineEntry({ [field]: value }));
    assert.equal(changed.material.length, 1, `${field} must remain material`);
  }
});

test('routine comment removal does not create punctuation-only drift', () => {
  const commentsBeforeComma = compareSection(
    'routines',
    routineEntry({ routine_body: "BEGIN PERFORM audit_event('payroll' /* reason */, employee_id); RETURN 1; END;" }),
    routineEntry({ routine_body: "BEGIN PERFORM audit_event('payroll', employee_id); RETURN 1; END;" }),
  );
  assert.equal(commentsBeforeComma.material.length, 0);
  assert.equal(commentsBeforeComma.normalized.length, 1);

  const changedLiteral = compareSection(
    'routines',
    routineEntry({ routine_body: "BEGIN PERFORM audit_event('payroll', employee_id); RETURN 1; END;" }),
    routineEntry({ routine_body: "BEGIN PERFORM audit_event('attendance', employee_id); RETURN 1; END;" }),
  );
  assert.equal(changedLiteral.material.length, 1);
});

test('routine ACL object property order is representation-only', () => {
  const left = routineEntry({
    execute_acl: [{ grantee: 'service_role', privilege: 'EXECUTE', grantable: false }],
  });
  const right = routineEntry({
    execute_acl: [{ grantable: false, privilege: 'EXECUTE', grantee: 'service_role' }],
  });
  const comparison = compareSection('routines', left, right);
  assert.equal(comparison.material.length, 0);
});

test('view comparison ignores internal aliases but detects real query behavior changes', () => {
  const base = { schema_name: 'public', view_name: 'employee_names', view_kind: 'v', options: ['security_invoker=true'] };
  const equivalent = compareSection(
    'views',
    { ...base, definition: 'SELECT e.id, e.name FROM public.employees e WHERE e.is_active' },
    { ...base, definition: 'SELECT employee.id, employee.name FROM public.employees AS employee WHERE employee.is_active' },
  );
  assert.equal(equivalent.material.length, 0);
  assert.equal(equivalent.normalized.length, 1);

  const changed = compareSection(
    'views',
    { ...base, definition: 'SELECT e.id, e.name FROM public.employees e WHERE e.is_active' },
    { ...base, definition: 'SELECT e.id, e.name FROM public.employees e WHERE NOT e.is_active' },
  );
  assert.equal(changed.material.length, 1);
});

test('view comparison keeps output aliases material because they define the API shape', () => {
  const base = { schema_name: 'public', view_name: 'employee_names', view_kind: 'v', options: ['security_invoker=true'] };
  const comparison = compareSection(
    'views',
    { ...base, definition: 'SELECT e.name AS employee_name FROM public.employees e' },
    { ...base, definition: 'SELECT employee.name AS display_name FROM public.employees AS employee' },
  );
  assert.equal(comparison.material.length, 1);
});

test('view comparison normalizes derived-table aliases and boolean reloption spelling', () => {
  const local = {
    schema_name: 'public', view_name: 'employee_totals', view_kind: 'v',
    options: ['security_invoker=true'],
    definition: 'SELECT totals.id FROM (SELECT e.id FROM employees e) totals ON true',
  };
  const remote = {
    ...local,
    options: ['security_invoker=on'],
    definition: 'SELECT x.id FROM (SELECT worker.id FROM employees worker) x ON true',
  };
  const comparison = compareSection('views', local, remote);
  assert.equal(comparison.material.length, 0);
  assert.equal(comparison.normalized.length, 2);
});

test('catalog snapshot captures semantic index, constraint, column, and routine security metadata', () => {
  const snapshot = readFileSync('scripts/baseline/catalog-snapshot.sql', 'utf8');
  for (const requiredFragment of [
    'collation', 'indisunique', 'access_method', 'key_expressions',
    'include_expressions', 'operator_classes', 'condeferrable',
    'initially_deferred', 'p.proowner', 'execute_acl', 'p.proisstrict',
    'p.proparallel', 'p.proleakproof', 'language_name', 'return_type',
    'routine_body',
  ]) {
    assert.match(snapshot, new RegExp(requiredFragment.replace('.', '\\.'), 'u'));
  }
  assert.doesNotMatch(snapshot, /pg_get_functiondef\(p\.oid\)\s+AS definition/u);
});
