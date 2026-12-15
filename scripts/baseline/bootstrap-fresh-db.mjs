#!/usr/bin/env node

import { systemTool } from '../system-tool.mjs';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { listPendingLocalMigrations } from '../database/prepush-gate-lib.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const BASELINE_DIR = path.join(REPO_ROOT, 'supabase', 'baseline');
const TESTS_DIR = path.join(REPO_ROOT, 'supabase', 'tests');
const MANIFEST_PATH = path.join(BASELINE_DIR, 'legacy-migrations.json');
const INDEX_REGISTRY_PATH = path.join(BASELINE_DIR, 'registry_indexes.json');
const DEFAULT_WORKDIR = path.join(REPO_ROOT, '.tmp', 'supabase-baseline-runtime');
const LOCAL_PROJECT_ID = 'baseline-runtime-local';

const BLOCKED_SUBCOMMANDS = [
  'db push',
  'migration repair',
  'db reset --linked',
  'link',
];

const REMOTE_ENV_KEYS = [
  'SUPABASE_DB_URL',
  'DATABASE_URL',
  'SUPABASE_URL',
  'SUPABASE_ACCESS_TOKEN',
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_PROJECT_REF',
];

export function loadPolicy(repoRoot = REPO_ROOT) {
  const policyPath = path.join(repoRoot, 'supabase', 'migration-policy.json');
  return JSON.parse(readFileSync(policyPath, 'utf8'));
}

export function assertBootstrapSafety({
  argv = process.argv,
  env = process.env,
  policy = loadPolicy(),
}) {
  const errors = [];
  const joined = argv.join(' ');
  for (const blocked of BLOCKED_SUBCOMMANDS) {
    if (joined.includes(blocked)) errors.push(`Blocked subcommand detected in argv: ${blocked}`);
  }
  if (joined.includes('--linked')) errors.push('Blocked flag: --linked');
  if (env.SUPABASE_WORKDIR && !env.SUPABASE_WORKDIR.includes('.tmp')) {
    errors.push('SUPABASE_WORKDIR must point to a disposable .tmp path for baseline bootstrap');
  }
  for (const key of REMOTE_ENV_KEYS) {
    const value = env[key];
    if (!value) continue;
    if (value.includes(policy.productionProjectRef)) {
      errors.push(`Remote/production reference detected in ${key}`);
    }
    if (/supabase\.co|pooler\.supabase\.com/iu.test(value)) {
      errors.push(`Remote database URL detected in ${key}`);
    }
  }
  if (errors.length > 0) {
    throw new Error(`Baseline bootstrap safety check failed:\n- ${errors.join('\n- ')}`);
  }
}

export function localSupabaseConfig(projectId = LOCAL_PROJECT_ID) {
  return `# Generated for isolated baseline bootstrap — not linked to Production
project_id = "${projectId}"

[api]
enabled = true
port = 55321
schemas = ["public", "graphql_public"]
extra_search_path = ["public", "extensions"]
max_rows = 1000

[db]
port = 55322
shadow_port = 55320
major_version = 17

[studio]
enabled = false
port = 55323

[inbucket]
enabled = false
port = 55324

[storage]
enabled = true

[auth]
enabled = true
site_url = "http://127.0.0.1:3000"
`;
}

function removeProjectContainers(projectId = LOCAL_PROJECT_ID) {
  const lookup = spawnSync(systemTool('docker'), ['ps', '-aq', '-f', `name=${projectId}`], { encoding: 'utf8' });
  if (lookup.error) throw lookup.error;
  const ids = lookup.stdout
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter(Boolean);
  if (ids.length === 0) return;
  spawnSync(systemTool('docker'), ['rm', '-f', ...ids], { encoding: 'utf8', stdio: 'inherit' });
}

function stopDisposableStack(workdir, projectId = LOCAL_PROJECT_ID) {
  if (existsSync(path.join(workdir, 'supabase', 'config.toml'))) {
    try {
      runSupabase(['stop', '--no-backup'], { workdir });
    } catch {
      // Best-effort cleanup for interrupted prior runs.
    }
  }
  removeProjectContainers(projectId);
}

export function prepareIsolatedWorkdir({
  repoRoot = REPO_ROOT,
  workdir = DEFAULT_WORKDIR,
  policy = loadPolicy(),
}) {
  stopDisposableStack(workdir);
  const supabaseDir = path.join(workdir, 'supabase');
  const migrationsDir = path.join(supabaseDir, 'migrations');
  rmSync(workdir, { recursive: true, force: true });
  mkdirSync(migrationsDir, { recursive: true });
  writeFileSync(path.join(supabaseDir, 'config.toml'), localSupabaseConfig(), 'utf8');

  return { workdir, supabaseDir, migrationsDir, policy, repoRoot };
}

const LOCAL_BOOTSTRAP_FIXTURE = path.join(
  REPO_ROOT,
  'supabase',
  'oneoff',
  'super_admin_local_bootstrap_fixture.sql',
);
const FIDELITY_REPAIRS = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  'fidelity-repairs.sql',
);

export function applyBaselineFidelityRepairs(containerId) {
  if (!existsSync(FIDELITY_REPAIRS)) {
    throw new Error(`Missing baseline fidelity repairs: ${FIDELITY_REPAIRS}`);
  }
  psqlFile(containerId, FIDELITY_REPAIRS);
}

export function seedLocalBootstrapFixtures(containerId) {
  if (!existsSync(LOCAL_BOOTSTRAP_FIXTURE)) {
    throw new Error(`Missing local bootstrap fixture: ${LOCAL_BOOTSTRAP_FIXTURE}`);
  }
  psqlFile(containerId, LOCAL_BOOTSTRAP_FIXTURE);
}

export function applyMigrationFiles(
  containerId,
  filenames,
  { repoRoot = REPO_ROOT, policy = loadPolicy() } = {},
) {
  const applied = [];
  for (const filename of filenames) {
    const filePath = path.join(repoRoot, policy.migrationsDirectory, filename);
    if (!existsSync(filePath)) {
      throw new Error(`Missing migration file: ${filePath}`);
    }
    psqlFile(containerId, filePath);
    const version = filename.slice(0, 14);
    psqlExec(
      containerId,
      `
INSERT INTO supabase_migrations.schema_migrations (version)
VALUES ('${version}')
ON CONFLICT (version) DO NOTHING;
`,
    );
    applied.push(version);
  }
  return applied;
}

export function applyForwardMigrations(containerId, options = {}) {
  const policy = options.policy ?? loadPolicy(options.repoRoot);
  return applyMigrationFiles(containerId, policy.forwardMigrationsAfterCutoff, options);
}

const SUPABASE_BIN =
  process.platform === 'win32'
    ? path.join(process.env.APPDATA ?? '', 'npm', 'supabase.cmd')
    : 'supabase';

function runSupabase(args, { workdir, inherit = false }) {
  const result = spawnSync(SUPABASE_BIN, args, {
    cwd: workdir,
    encoding: 'utf8',
    stdio: inherit ? 'inherit' : 'pipe',
    shell: process.platform === 'win32',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const stderr = result.stderr?.trim() ?? '';
    const stdout = result.stdout?.trim() ?? '';
    throw new Error(
      `supabase ${args.join(' ')} failed (${result.status})\n${stderr}\n${stdout}`.trim(),
    );
  }
  return `${result.stdout ?? ''}${result.stderr ?? ''}`.trim();
}

function resolveDbContainer(workdir, projectId = LOCAL_PROJECT_ID) {
  const status = runSupabase(['status', '--output', 'json'], { workdir });
  const jsonStart = status.indexOf('{');
  const jsonEnd = status.lastIndexOf('}');
  if (jsonStart >= 0 && jsonEnd >= jsonStart) {
    const parsed = JSON.parse(status.slice(jsonStart, jsonEnd + 1));
    const containerId = parsed.DB_CONTAINER_ID ?? parsed.dbContainerId;
    if (containerId) return containerId;
  }

  const containerName = `supabase_db_${projectId}`;
  const lookup = spawnSync(
    systemTool('docker'),
    ['ps', '-q', '-f', `name=^/${containerName}$`],
    { encoding: 'utf8' },
  );
  if (lookup.error) throw lookup.error;
  const containerId = lookup.stdout.trim();
  if (!containerId) {
    throw new Error(`DB container "${containerName}" not found after supabase start`);
  }
  return containerId;
}

function psqlExec(containerId, sql, { onErrorStop = true } = {}) {
  return execFileSync(
    systemTool('docker'),
    [
      'exec',
      '-i',
      containerId,
      'psql',
      '-U',
      'postgres',
      '-d',
      'postgres',
      '-v',
      onErrorStop ? 'ON_ERROR_STOP=1' : 'ON_ERROR_STOP=0',
    ],
    { input: sql, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] },
  );
}

function psqlFile(containerId, filePath, options) {
  const sql = readFileSync(filePath, 'utf8');
  return psqlExec(containerId, sql, options);
}

export function ensureMigrationTrackingSchema(containerId) {
  psqlExec(
    containerId,
    `
CREATE SCHEMA IF NOT EXISTS supabase_migrations;
CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations (
  version text PRIMARY KEY,
  statements text[],
  name text
);
`,
  );
}

export function seedLocalMigrationHistory(containerId, manifest) {
  const versions = manifest.coveredHistoricalMigrations.map((item) => item.version);
  if (versions.length === 0) throw new Error('No covered historical migrations to seed');
  const values = versions.map((version) => `('${version}')`).join(',\n  ');
  psqlExec(
    containerId,
    `
INSERT INTO supabase_migrations.schema_migrations (version)
VALUES
  ${values}
ON CONFLICT (version) DO NOTHING;
`,
  );
  return versions.length;
}

export function applyBaselineSql(containerId, policy = loadPolicy()) {
  for (const filename of policy.baselineSqlFiles) {
    psqlFile(containerId, path.join(BASELINE_DIR, filename));
  }
}

export function selectBaselineIndexDefinitions(registry, indexableRelations) {
  return Object.values(registry)
    .filter((entry) => indexableRelations.has(entry.table))
    // Source: 20260326021000_phase_1_1_remove_company_id_single_org.sql.
    // The registry retains historical index lineage, while the final baseline
    // intentionally has no company_id columns or indexes.
    .filter((entry) => !/\bcompany_id\b/iu.test(entry.definition ?? ''))
    // Source: 20260810120000_leave_management_system.sql. The old leave table
    // (and its type column/index) was archived and replaced by leave_type_id.
    .filter((entry) => ![
      'idx_leave_requests_type',
      'idx_leave_requests_start_date',
      'idx_leave_requests_reviewer_id',
      'idx_leave_requests_created_by',
    ].includes(entry.name))
    .map((entry) => entry.definition)
    .filter(Boolean);
}

export function applyBaselineIndexRegistry(containerId) {
  const relationOutput = psqlExec(
    containerId,
    `COPY (
      SELECT format('%I.%I', namespace.nspname, relation.relname)
      FROM pg_class relation
      JOIN pg_namespace namespace ON namespace.oid = relation.relnamespace
      WHERE namespace.nspname IN ('public', 'private', 'app_archive')
        AND relation.relkind IN ('r', 'p', 'm')
    ) TO STDOUT;`,
  );
  const indexableRelations = new Set(
    relationOutput.split(/\r?\n/u).map((line) => line.trim()).filter(Boolean),
  );
  const registry = JSON.parse(readFileSync(INDEX_REGISTRY_PATH, 'utf8'));
  const definitions = selectBaselineIndexDefinitions(registry, indexableRelations);
  if (definitions.length > 0) psqlExec(containerId, definitions.join('\n'));
  return definitions.length;
}

export function runPgTapTests(containerId, testsDir = TESTS_DIR, filter = null) {
  const results = [];
  const allowed = filter ? new Set(filter) : null;
  for (const filename of readdirSync(testsDir).filter((name) => name.endsWith('.test.sql')).sort()) {
    if (allowed && !allowed.has(filename)) continue;
    const filePath = path.join(testsDir, filename);
    try {
      const output = psqlFile(containerId, filePath);
      const failed = pgTapOutputFailed(output);
      results.push(
        failed
          ? { filename, ok: false, error: output.split('\n').slice(-8).join('\n').trim() }
          : { filename, ok: true },
      );
    } catch (error) {
      results.push({ filename, ok: false, error: error.message });
    }
  }
  return results;
}

export function pgTapOutputFailed(output) {
  const failurePatterns = [
    /^[ \t]*not ok /mu,
    /# Looks like you failed/u,
    /^[ \t]*ERROR:/mu,
    /^[ \t]*Bail out!/imu,
  ];
  if (failurePatterns.some((pattern) => pattern.test(output))) return true;

  const plans = [...output.matchAll(/^[ \t]*1\.\.(\d+)[ \t]*(?:#.*)?$/gmu)];
  if (plans.length !== 1) return true;
  const expectedCount = Number(plans[0][1]);
  const assertions = [...output.matchAll(/^[ \t]*ok[ \t]+(\d+)\b/gmu)];
  return assertions.length !== expectedCount ||
    assertions.some((assertion, index) => Number(assertion[1]) !== index + 1);
}

export function captureCatalog(containerId, repoRoot = REPO_ROOT) {
  const snapshotPath = path.join(repoRoot, 'scripts', 'baseline', 'catalog-snapshot.sql');
  const sql = readFileSync(snapshotPath, 'utf8');
  const raw = execFileSync(
    systemTool('docker'),
    ['exec', '-i', containerId, 'psql', '-U', 'postgres', '-d', 'postgres', '-X', '-qAt'],
    { input: sql, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 },
  );
  const firstBrace = raw.indexOf('{');
  const lastBrace = raw.lastIndexOf('}');
  if (firstBrace < 0 || lastBrace < firstBrace) {
    throw new Error('Catalog snapshot did not return JSON');
  }
  return JSON.parse(raw.slice(firstBrace, lastBrace + 1));
}

export function verifyCatalogParity(
  catalog,
  manifest,
  migrationCount,
  expectedMigrationCount = manifest.totalMigrationCount,
) {
  const errors = [];
  const relations = catalog.relations ?? [];
  const tables = relations.filter(
    (item) => item.relation_kind === 'r' || item.relation_kind === 'p',
  );
  const policies = catalog.policies ?? [];
  if (tables.length < 70) errors.push(`Expected at least 70 tables, found ${tables.length}`);
  if (policies.length < 250) {
    errors.push(`Expected at least 250 RLS policies (validated baseline ~258), found ${policies.length}`);
  }
  if (migrationCount != null && Number(migrationCount) !== expectedMigrationCount) {
    errors.push(`Expected ${expectedMigrationCount} schema_migrations rows, found ${migrationCount}`);
  }
  return { ok: errors.length === 0, errors };
}

export async function bootstrapFreshDatabase({
  repoRoot = REPO_ROOT,
  workdir = DEFAULT_WORKDIR,
  keepRunning = false,
  skipDocker = false,
  extraMigrationFilenames = [],
  sqlTestFilter = null,
} = {}) {
  assertBootstrapSafety({ policy: loadPolicy(repoRoot) });
  const policy = loadPolicy(repoRoot);
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));

  const paths = prepareIsolatedWorkdir({ repoRoot, workdir, policy });

  if (skipDocker) {
    return { skipped: true, reason: 'skipDocker=true', ...paths };
  }

  runSupabase(
    [
      'start',
      '--exclude',
      'gotrue,realtime,storage-api,imgproxy,kong,mailpit,postgrest,postgres-meta,studio,edge-runtime,logflare,vector,supavisor',
    ],
    { workdir, inherit: true },
  );

  const containerId = resolveDbContainer(workdir);
  applyBaselineSql(containerId, policy);
  applyBaselineIndexRegistry(containerId);
  applyBaselineFidelityRepairs(containerId);
  ensureMigrationTrackingSchema(containerId);
  const seeded = seedLocalMigrationHistory(containerId, manifest);
  seedLocalBootstrapFixtures(containerId);
  const forwardVersions = applyForwardMigrations(containerId, { repoRoot, policy });
  const extraVersions = applyMigrationFiles(containerId, extraMigrationFilenames, {
    repoRoot,
    policy,
  });

  const pgTap = runPgTapTests(containerId, TESTS_DIR, sqlTestFilter);
  const failedTests = pgTap.filter((item) => !item.ok);
  if (failedTests.length > 0) {
    throw new Error(
      `pgTAP tests failed:\n${failedTests.map((item) => `- ${item.filename}: ${item.error}`).join('\n')}`,
    );
  }

  const catalog = captureCatalog(containerId, repoRoot);
  const migrationCount = execFileSync(
    systemTool('docker'),
    [
      'exec',
      containerId,
      'psql',
      '-U',
      'postgres',
      '-d',
      'postgres',
      '-X',
      '-qAt',
      '-c',
      'SELECT count(*) FROM supabase_migrations.schema_migrations;',
    ],
    { encoding: 'utf8' },
  ).trim();
  // Count what this replay actually applies, not every file on disk.
  // manifest.totalMigrationCount is derived from the migrations directory, so it
  // also counts migrations that are authored but not yet applied to Production.
  // Those arrive here through extraMigrationFilenames instead, so using the
  // total would double-count them (and, for a plain replay that passes no
  // extras, would expect rows for migrations this run never applies).
  const expectedMigrationCount =
    manifest.coveredHistoricalCount +
    policy.forwardMigrationsAfterCutoff.length +
    extraMigrationFilenames.length;
  const parity = verifyCatalogParity(catalog, manifest, migrationCount, expectedMigrationCount);
  if (!parity.ok) {
    throw new Error(`Catalog parity failed:\n- ${parity.errors.join('\n- ')}`);
  }

  if (!keepRunning) {
    runSupabase(['stop', '--no-backup'], { workdir, inherit: true });
  }

  return {
    skipped: false,
    workdir,
    seededMigrationRows: seeded,
    forwardMigrationVersions: forwardVersions,
    extraMigrationVersions: extraVersions,
    pgTapPassed: pgTap.length,
    catalog,
    parity,
  };
}

async function main() {
  const args = process.argv.slice(2);
  validateBootstrapArguments(args);
  if (args.includes('--help') || args.includes('-h')) {
    process.stdout.write(
      'Usage: node scripts/baseline/bootstrap-fresh-db.mjs [--keep] [--skip-docker]\n' +
      'Rebuild and validate the disposable local baseline; never connects to Production.\n' +
      '  --keep         Leave the disposable stack running after validation.\n' +
      '  --skip-docker  Recreate the workdir only; stops an existing disposable stack.\n',
    );
    return;
  }
  const keepRunning = args.includes('--keep');
  const skipDocker = args.includes('--skip-docker');
  const policy = loadPolicy();
  const extraMigrationFilenames = listPendingLocalMigrations(
    path.join(REPO_ROOT, policy.migrationsDirectory),
    policy.immutableThrough,
  );
  const result = await bootstrapFreshDatabase({ keepRunning, skipDocker, extraMigrationFilenames });
  if (result.skipped) {
    process.stdout.write(`Baseline bootstrap skipped (${result.reason}).\n`);
    return;
  }
  process.stdout.write(
    [
      'Baseline bootstrap succeeded.',
      `Seeded ${result.seededMigrationRows} historical migration rows (local only).`,
      `pgTAP: ${result.pgTapPassed} file(s) passed.`,
      'Catalog parity: PASS.',
      keepRunning ? `Disposable stack left running in ${result.workdir}` : 'Disposable stack destroyed.',
    ].join('\n'),
  );
  process.stdout.write('\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    process.stderr.write(`${error.stack ?? error.message}\n`);
    process.exitCode = 1;
  });
}

function validateBootstrapArguments(args) {
  const supported = new Set(['--help', '-h', '--keep', '--skip-docker']);
  const unknown = args.find((argument) => !supported.has(argument));
  if (unknown) throw new Error(`Unknown argument: ${unknown}`);

}
