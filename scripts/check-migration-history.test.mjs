import assert from 'node:assert/strict';
import test from 'node:test';

import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  evaluateBaselineChanges,
  evaluateChanges,
  evaluateForwardMigrationRegistration,
  extractDefinedObjects,
  findDuplicateDefinitions,
  resolveChangeImmutableThrough,
  resolveMaintenanceBranch,
  splitSqlStatements,
} from './check-migration-history.mjs';
import { listPendingLocalMigrations } from './database/prepush-gate-lib.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('evaluates migration additions against the comparison-base policy boundary', () => {
  const boundary = resolveChangeImmutableThrough('old-push-base', '20260912090000', {
    isValidRef: () => true,
    runGit: ([command]) => {
      if (command === 'merge-base') return 'comparison-commit';
      return JSON.stringify({ immutableThrough: '20260907095515' });
    },
  });

  assert.equal(boundary, '20260907095515');
});

test('keeps function bodies with semicolons in one statement', () => {
  const statements = splitSqlStatements(
    'CREATE FUNCTION public.f() RETURNS void AS $$ BEGIN PERFORM 1; END; $$ LANGUAGE plpgsql; SELECT 1;',
  );
  assert.equal(statements.length, 2);
});

test('extracts schema objects and overloaded function identities', () => {
  const objects = extractDefinedObjects(`
    CREATE OR REPLACE VIEW public.sample_view AS SELECT 1;
    CREATE FUNCTION public.sample(p_id uuid) RETURNS void LANGUAGE sql AS $$ SELECT; $$;
    CREATE FUNCTION public.sample(p_id text) RETURNS void LANGUAGE sql AS $$ SELECT; $$;
    CREATE POLICY "read sample" ON public.samples FOR SELECT USING (true);
    CREATE TRIGGER touch_sample BEFORE UPDATE ON public.samples
      FOR EACH ROW EXECUTE FUNCTION public.touch_row();
  `);

  assert.deepEqual(objects, [
    'view:public.sample_view',
    'function:public.sample(p_id uuid)',
    'function:public.sample(p_id text)',
    'policy:public.samples:read sample',
    'trigger:public.samples:touch_sample',
  ]);
});

test('finds repeated definitions across newly added migrations', () => {
  const duplicates = findDuplicateDefinitions([
    { name: 'one.sql', sql: 'CREATE OR REPLACE VIEW public.dashboard AS SELECT 1;' },
    { name: 'two.sql', sql: 'CREATE OR REPLACE VIEW public.dashboard AS SELECT 2;' },
  ]);

  assert.deepEqual(duplicates, [
    { object: 'view:public.dashboard', occurrences: ['one.sql', 'two.sql'] },
  ]);
});

test('blocks edits to applied history and backdated additions', () => {
  const errors = evaluateChanges({
    immutableThrough: '20260813150000',
    changes: [
      { status: 'M', path: 'supabase/migrations/20260813140000_effective_permission_precedence.sql' },
      { status: 'A', path: 'supabase/migrations/20260812003000_backdated.sql' },
    ],
    newFiles: [],
  });

  assert.equal(errors.length, 2);
  assert.match(errors[0], /immutable/u);
  assert.match(errors[1], /newer than/u);
});

test('allows one forward-only migration for one object', () => {
  const errors = evaluateChanges({
    immutableThrough: '20260813150000',
    changes: [{ status: 'A', path: 'supabase/migrations/20260813160000_dashboard.sql' }],
    newFiles: [
      {
        name: 'supabase/migrations/20260813160000_dashboard.sql',
        sql: 'CREATE OR REPLACE VIEW public.dashboard AS SELECT 1;',
      },
    ],
  });

  assert.deepEqual(errors, []);
});

test('blocks canonical baseline edits outside an approved maintenance workflow', () => {
  const errors = evaluateBaselineChanges(
    [{ status: 'M', path: 'supabase/baseline/003_operations.sql' }],
    {
      maintenanceRequested: false,
      branch: 'chore/supabase-prepush-gate',
      baselineDirectory: 'supabase/baseline',
      baselineSqlFiles: ['003_operations.sql'],
      maintenancePolicy: { approvedBranches: ['chore/supabase-prepush-gate'] },
    },
  );

  assert.deepEqual(errors, [
    'Baseline SQL is protected (M): supabase/baseline/003_operations.sql',
  ]);
});

test('allows listed baseline files only on the explicitly approved maintenance branch', () => {
  const errors = evaluateBaselineChanges(
    [{ status: 'M', path: 'supabase/baseline/003_operations.sql' }],
    {
      maintenanceRequested: true,
      branch: 'chore/supabase-prepush-gate',
      baselineDirectory: 'supabase/baseline',
      baselineSqlFiles: ['003_operations.sql'],
      maintenancePolicy: { approvedBranches: ['chore/supabase-prepush-gate'] },
    },
  );

  assert.deepEqual(errors, []);
});

test('rejects baseline maintenance on an unapproved branch', () => {
  const errors = evaluateBaselineChanges(
    [{ status: 'M', path: 'supabase/baseline/003_operations.sql' }],
    {
      maintenanceRequested: true,
      branch: 'main',
      baselineDirectory: 'supabase/baseline',
      baselineSqlFiles: ['003_operations.sql'],
      maintenancePolicy: { approvedBranches: ['chore/supabase-prepush-gate'] },
    },
  );

  assert.deepEqual(errors, ['Baseline maintenance is not approved on branch main']);
});

test('rejects unlisted baseline SQL even during approved maintenance', () => {
  const errors = evaluateBaselineChanges(
    [{ status: 'A', path: 'supabase/baseline/009_unreviewed.sql' }],
    {
      maintenanceRequested: true,
      branch: 'chore/supabase-prepush-gate',
      baselineDirectory: 'supabase/baseline',
      baselineSqlFiles: ['003_operations.sql'],
      maintenancePolicy: { approvedBranches: ['chore/supabase-prepush-gate'] },
    },
  );

  assert.deepEqual(errors, [
    'Baseline maintenance may edit only listed canonical files: supabase/baseline/009_unreviewed.sql',
  ]);
});

test('a spoofed GITHUB_HEAD_REF cannot authorize baseline maintenance', () => {
  // A fork PR can name its source branch anything, including an approved name.
  // In CI the checkout is a detached HEAD, so there is no local branch.
  const spoofed = resolveMaintenanceBranch({
    env: {
      GITHUB_HEAD_REF: 'chore/supabase-prepush-gate',
      GITHUB_REF_NAME: 'chore/supabase-prepush-gate',
      GITHUB_ACTIONS: 'true',
    },
    readLocalBranch: () => '',
  });
  assert.equal(spoofed, '', 'PR-controlled ref variables must not resolve a branch');

  // And the resolved value must not unlock a protected baseline edit.
  const errors = evaluateBaselineChanges(
    [{ status: 'M', path: 'supabase/baseline/003_operations.sql' }],
    {
      maintenanceRequested: true,
      branch: spoofed,
      baselineSqlFiles: ['003_operations.sql'],
      maintenancePolicy: { approvedBranches: ['chore/supabase-prepush-gate'] },
    },
  );
  assert.deepEqual(errors, ['Baseline maintenance is not approved on branch <detached>']);
});

test('the approval flag alone is not sufficient without an approved local branch', () => {
  const errors = evaluateBaselineChanges(
    [{ status: 'M', path: 'supabase/baseline/003_operations.sql' }],
    {
      maintenanceRequested: true,
      branch: 'some/other-branch',
      baselineSqlFiles: ['003_operations.sql'],
      maintenancePolicy: { approvedBranches: ['chore/supabase-prepush-gate'] },
    },
  );
  assert.deepEqual(errors, ['Baseline maintenance is not approved on branch some/other-branch']);
});

test('a trusted local checkout still authorizes baseline maintenance', () => {
  const branch = resolveMaintenanceBranch({
    env: { GITHUB_HEAD_REF: 'attacker/controlled' },
    readLocalBranch: () => 'chore/supabase-prepush-gate',
  });
  assert.equal(branch, 'chore/supabase-prepush-gate', 'the local branch wins over any env ref');

  const errors = evaluateBaselineChanges(
    [{ status: 'M', path: 'supabase/baseline/003_operations.sql' }],
    {
      maintenanceRequested: true,
      branch,
      baselineSqlFiles: ['003_operations.sql'],
      maintenancePolicy: { approvedBranches: ['chore/supabase-prepush-gate'] },
    },
  );
  assert.deepEqual(errors, []);
});

test('applied-migration immutability is unconditional, regardless of maintenance approval', () => {
  // No maintenance option exists on this path at all; prove the guard holds for
  // the same inputs that would satisfy baseline maintenance.
  const errors = evaluateChanges({
    changes: [{ status: 'M', path: 'supabase/migrations/20260813150000_profiles_super_admin.sql' }],
    immutableThrough: '20260813150000',
    newFiles: [],
  });
  assert.deepEqual(errors, [
    'Applied migration is immutable (M): supabase/migrations/20260813150000_profiles_super_admin.sql',
  ]);
});

test('historical P0 migrations remain ordered and immutable as the Production boundary advances', () => {
  const policy = JSON.parse(
    readFileSync(path.join(REPO_ROOT, 'supabase', 'migration-policy.json'), 'utf8'),
  );
  const appliedP0Migrations = [
    '20260828132424_p0_b6_salary_payment_integrity.sql',
    '20260828213540_p0_b7_employer_banking_access.sql',
    '20260828225307_p0_payroll_authority_permissions.sql',
    '20260828233000_p0_qiwa_contract_value.sql',
    '20260829151100_p0_qiwa_wage_components.sql',
  ];
  assert.ok(policy.immutableThrough >= '20260919235019');
  const firstP0Index = policy.forwardMigrationsAfterCutoff.indexOf(appliedP0Migrations[0]);
  assert.ok(firstP0Index >= 0);
  assert.deepEqual(policy.forwardMigrationsAfterCutoff.slice(firstP0Index, firstP0Index + 5), appliedP0Migrations);
  assert.deepEqual(policy.forwardMigrationsAfterCutoff.slice(firstP0Index + 5, firstP0Index + 15), [
    '20260831055516_harden_production_table_privileges.sql',
    '20260831235117_remove_obsolete_user_telegram_integrations.sql',
    '20260903113612_fix_service_role_app_targets_acl.sql',
    '20260904162907_fix_service_role_apps_acl.sql',
    '20260907095515_grant_authenticated_leave_balances_select.sql',
    '20260912090000_grant_anon_public_system_settings_columns.sql',
    '20260913055054_batch_alerts_page_data.sql',
    '20260913055600_enable_employee_targets_realtime.sql',
    '20260914140000_leave_flight_ticket_and_policy_cycle.sql',
    '20260919235019_restore_salary_daily_shifts_service_role_read.sql',
  ]);

  const errors = evaluateChanges({
    immutableThrough: policy.immutableThrough,
    changes: appliedP0Migrations.map((filename) => ({
      status: 'M',
      path: `supabase/migrations/${filename}`,
    })),
    newFiles: [],
  });
  assert.deepEqual(
    errors,
    appliedP0Migrations.map(
      (filename) => `Applied migration is immutable (M): supabase/migrations/${filename}`,
    ),
  );
});

test('the real policy requires every new migration to be newer than the Production boundary', () => {
  const policy = JSON.parse(
    readFileSync(path.join(REPO_ROOT, 'supabase', 'migration-policy.json'), 'utf8'),
  );
  const boundaryCandidate = `supabase/migrations/${policy.immutableThrough}_backdated.sql`;
  const nextVersion = (BigInt(policy.immutableThrough) + 1n).toString().padStart(14, '0');
  const nextCandidate = `supabase/migrations/${nextVersion}_forward_only.sql`;
  const errors = evaluateChanges({
    immutableThrough: policy.immutableThrough,
    changes: [
      { status: 'A', path: boundaryCandidate },
      { status: 'A', path: nextCandidate },
    ],
    newFiles: [
      { name: boundaryCandidate, sql: 'CREATE TABLE public.backdated_guard(id bigint);' },
      { name: nextCandidate, sql: 'CREATE TABLE public.forward_guard(id bigint);' },
    ],
  });

  assert.deepEqual(errors, [`New migration must be newer than ${policy.immutableThrough}: ${boundaryCandidate}`]);
});

// ─── forwardMigrationsAfterCutoff / pending-extra separation ──────────────────
//
// The replay applies migrations from two disjoint sources: the policy's
// forwardMigrationsAfterCutoff (already applied to Production) and, under
// db:prepush only, the pending set computed from immutableThrough. A file that
// appears in both is applied twice and inflates the expected schema_migrations
// count by one, because expectedMigrationCount sums the two lists while the
// version insert is ON CONFLICT DO NOTHING. These tests pin the separation.

const WINDOW = {
  baselineHistoryCoverageCutoff: '20260812003000',
  immutableThrough: '20260816121000',
};
const DISK = [
  '20260812003000_baseline_cutoff.sql',
  '20260813000000_applied_one.sql',
  '20260816121000_applied_last.sql',
  '20260816130000_still_pending.sql',
];

test('A. an applied forward migration is registered exactly once and accepted', () => {
  const errors = evaluateForwardMigrationRegistration({
    registered: ['20260813000000_applied_one.sql', '20260816121000_applied_last.sql'],
    migrationFilenames: DISK,
    ...WINDOW,
  });
  assert.deepEqual(errors, []);
});

test('A. a duplicate entry in forwardMigrationsAfterCutoff is rejected', () => {
  const errors = evaluateForwardMigrationRegistration({
    registered: [
      '20260813000000_applied_one.sql',
      '20260813000000_applied_one.sql',
      '20260816121000_applied_last.sql',
    ],
    migrationFilenames: DISK,
    ...WINDOW,
  });
  assert.match(errors.join('\n'), /contains duplicate entries/u);
});

test('B/C. a pending migration must not also be registered as applied forward history', () => {
  // This is the exact defect: the pending file listed in both sources, so the
  // replay applies it once as forward history and again as a pending extra.
  const errors = evaluateForwardMigrationRegistration({
    registered: [
      '20260813000000_applied_one.sql',
      '20260816121000_applied_last.sql',
      '20260816130000_still_pending.sql',
    ],
    migrationFilenames: DISK,
    ...WINDOW,
  });
  assert.match(errors.join('\n'), /20260816130000_still_pending\.sql is newer than immutableThrough/u);
  assert.match(errors.join('\n'), /applied twice/u);
});

test('C. the two sources are disjoint for the real policy on disk', () => {
  // Generic, not filename-specific: whatever is pending right now must not
  // appear in forwardMigrationsAfterCutoff.
  const policy = JSON.parse(
    readFileSync(path.join(REPO_ROOT, 'supabase', 'migration-policy.json'), 'utf8'),
  );
  const migrationsDirectory = path.join(REPO_ROOT, policy.migrationsDirectory);
  const pending = listPendingLocalMigrations(migrationsDirectory, policy.immutableThrough);
  const registered = new Set(policy.forwardMigrationsAfterCutoff);

  const both = pending.filter((filename) => registered.has(filename));
  assert.deepEqual(both, [], `pending migrations must not be registered as applied: ${both.join(', ')}`);
});

test('D. the real policy registers exactly the applied-after-baseline window', () => {
  const policy = JSON.parse(
    readFileSync(path.join(REPO_ROOT, 'supabase', 'migration-policy.json'), 'utf8'),
  );
  const migrationsDirectory = path.join(REPO_ROOT, policy.migrationsDirectory);
  const errors = evaluateForwardMigrationRegistration({
    registered: policy.forwardMigrationsAfterCutoff,
    migrationFilenames: readdirSync(migrationsDirectory).filter((name) => name.endsWith('.sql')),
    immutableThrough: policy.immutableThrough,
    baselineHistoryCoverageCutoff: policy.baselineHistoryCoverageCutoff,
  });
  assert.deepEqual(errors, []);
});

test('D. the manifest agrees with applied history and tracks pending migrations separately', () => {
  // The manifest indexes every migration after the baseline cutoff, including
  // authored files that are still pending deployment. The policy only records
  // the applied portion of that window, so compare both sets explicitly rather
  // than treating pending files as applied history.
  const policy = JSON.parse(
    readFileSync(path.join(REPO_ROOT, 'supabase', 'migration-policy.json'), 'utf8'),
  );
  const manifest = JSON.parse(
    readFileSync(path.join(REPO_ROOT, 'supabase', 'baseline', 'legacy-migrations.json'), 'utf8'),
  );
  const migrationsDirectory = path.join(REPO_ROOT, policy.migrationsDirectory);
  const pending = listPendingLocalMigrations(migrationsDirectory, policy.immutableThrough);
  const expectedForward = [...policy.forwardMigrationsAfterCutoff, ...pending].sort();
  const manifestForward = manifest.forwardMigrationsAfterCutoff.map((item) => item.filename);

  assert.equal(manifest.forwardAfterCutoffCount, expectedForward.length);
  assert.deepEqual(manifestForward, expectedForward);
  assert.equal(policy.immutableThrough, manifest.immutableThrough);
  assert.equal(policy.baselineHistoryCoverageCutoff, manifest.baselineHistoryCoverageCutoff);
});

test('E. once a pending migration is deployed it becomes required forward history', () => {
  // Deployment bumps immutableThrough. The formerly pending file now falls
  // inside the window, so omitting it from the policy must be an error — the
  // mirror image of the defect above, and what keeps this from being fixed by
  // simply never registering anything.
  const deployed = { ...WINDOW, immutableThrough: '20260816130000' };
  const missing = evaluateForwardMigrationRegistration({
    registered: ['20260813000000_applied_one.sql', '20260816121000_applied_last.sql'],
    migrationFilenames: DISK,
    ...deployed,
  });
  assert.match(missing.join('\n'), /missing applied migration 20260816130000_still_pending\.sql/u);

  const complete = evaluateForwardMigrationRegistration({
    registered: [
      '20260813000000_applied_one.sql',
      '20260816121000_applied_last.sql',
      '20260816130000_still_pending.sql',
    ],
    migrationFilenames: DISK,
    ...deployed,
  });
  assert.deepEqual(complete, []);
});

test('E. with nothing pending, the policy is complete and the extra path is empty', () => {
  const allDeployed = { ...WINDOW, immutableThrough: '20260816130000' };
  const errors = evaluateForwardMigrationRegistration({
    registered: [
      '20260813000000_applied_one.sql',
      '20260816121000_applied_last.sql',
      '20260816130000_still_pending.sql',
    ],
    migrationFilenames: DISK,
    ...allDeployed,
  });
  assert.deepEqual(errors, []);
  assert.deepEqual(
    DISK.filter((filename) => filename.slice(0, 14) > allDeployed.immutableThrough),
    [],
  );
});

test('a migration already covered by the baseline must not be registered as forward history', () => {
  const errors = evaluateForwardMigrationRegistration({
    registered: ['20260812003000_baseline_cutoff.sql', '20260813000000_applied_one.sql', '20260816121000_applied_last.sql'],
    migrationFilenames: DISK,
    ...WINDOW,
  });
  assert.match(errors.join('\n'), /already covered by the baseline/u);
});

test('a registered file that does not exist on disk is reported', () => {
  const errors = evaluateForwardMigrationRegistration({
    registered: ['20260813000000_applied_one.sql', '20260816121000_applied_last.sql', '20260814000000_ghost.sql'],
    migrationFilenames: DISK,
    ...WINDOW,
  });
  assert.match(errors.join('\n'), /names a missing file: 20260814000000_ghost\.sql/u);
});
