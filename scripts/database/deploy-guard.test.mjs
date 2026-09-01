import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { evaluateChanges } from '../check-migration-history.mjs';
import {
  assertProductionProjectRef,
  buildDeploymentConfirmation,
  calculateMigrationBatch,
  checkImmutableCutoffFreshness,
  containsDataDestructiveOperations,
  scanRepositoryForBlockedCommands,
  validateBackupEvidence,
} from './deploy-guard.mjs';
import { generateRestoreValidation } from './validate-backup-restore.mjs';
import {
  RESTORE_SCHEMA_VERSION,
  RESTORE_WORKFLOW,
  restoreArtifactSignature,
  restoreKeyPath,
} from './restore-evidence.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const sha256 = (value) => createHash('sha256').update(value).digest('hex');

function tempRepo(t) {
  const root = mkdtempSync(path.join(tmpdir(), 'wasla-deploy-guard-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(path.join(root, 'scripts', 'database'), { recursive: true });
  mkdirSync(path.join(root, '.backups', 'run'), { recursive: true });
  return root;
}

function write(root, relative, content) {
  const target = path.join(root, relative);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, content);
  return target;
}

function createEvidenceFixture(t, { migrationSql = "UPDATE public.orders SET status = 'archived';" } = {}) {
  const root = tempRepo(t);
  const migration = write(root, 'supabase/migrations/20260820010000_update_orders.sql', migrationSql);
  const batch = calculateMigrationBatch({ repoRoot: root, pendingFilePaths: [migration] });
  const sqlPath = '.backups/run/orders.sql';
  const sql = 'insert into public.orders values (1);';
  write(root, sqlPath, sql);
  const artifacts = [
    { path: sqlPath, sha256: sha256(sql), rowCounts: { 'public.orders': 1 } },
  ];
  const restorePath = '.backups/run/restore-validation.json';
  const runId = '11111111-1111-4111-8111-111111111111';
  const secret = Buffer.from('test-only-restore-validation-secret');
  const restore = {
    schemaVersion: RESTORE_SCHEMA_VERSION,
    workflow: RESTORE_WORKFLOW,
    status: 'passed',
    runId,
    generatedAt: '2026-08-20T00:00:00.000Z',
    batchDigest: batch.digest,
    affectedRelations: ['public.orders'],
    backupArtifacts: artifacts.map(({ path: artifactPath, sha256: artifactSha256 }) => ({
      path: artifactPath,
      sha256: artifactSha256,
    })),
    restoredRelations: [{ relation: 'public.orders', rowCount: 1 }],
  };
  restore.signature = restoreArtifactSignature(restore, secret);
  const restoreText = JSON.stringify(restore);
  write(root, restoreKeyPath(runId), secret);
  write(root, restorePath, restoreText);
  const evidence = {
    schemaVersion: 1,
    pendingMigrationVersions: batch.versions,
    batchDigest: batch.digest,
    affectedRelations: ['public.orders'],
    artifacts,
    restoreValidation: { artifactPath: restorePath, artifactSha256: sha256(restoreText) },
    humanAcknowledgement: {
      by: 'operator',
      at: '2026-08-20T00:00:00Z',
      statement: 'Approved exact data replacement.',
    },
  };
  return { root, migration, batch, evidence };
}

test('governance: deleting an applied migration is rejected', () => {
  const errors = evaluateChanges({
    immutableThrough: '20260819030000',
    changes: [{ status: 'D', path: 'supabase/migrations/20260816130000_delete_maintenance_invoice.sql' }],
    newFiles: [],
  });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /immutable/u);
});

test('governance: Production project refs fail closed on missing or mismatched identity', () => {
  assert.equal(assertProductionProjectRef({ linkedRef: null, expectedRef: 'production' }).ok, false);
  assert.equal(assertProductionProjectRef({ linkedRef: 'other', expectedRef: 'production' }).ok, false);
  assert.equal(assertProductionProjectRef({ linkedRef: 'production', expectedRef: 'production' }).ok, true);
});

for (const [name, sql, destructive] of [
  ['unqualified UPDATE', "UPDATE orders SET status = 'archived';", true],
  ['unbounded UPDATE', "UPDATE public.orders SET status = 'archived';", true],
  ['bounded UPDATE', "UPDATE public.orders SET status = 'archived' WHERE id = 1;", true],
  ['AS-alias UPDATE', "UPDATE public.orders AS candidate SET status = 'archived';", true],
  ['implicit-alias UPDATE', "UPDATE public.orders candidate SET status = 'archived';", true],
  ['quoted AS-alias UPDATE', 'UPDATE "public"."orders" AS "candidate" SET status = \'archived\';', true],
  ['quoted implicit-alias UPDATE', 'UPDATE "orders" candidate SET status = \'archived\';', true],
  ['line-comment UPDATE', "-- UPDATE public.orders SET status = 'x';\nSELECT 1;", false],
  ['block-comment UPDATE', "/* UPDATE public.orders SET status = 'x'; */ SELECT 1;", false],
  ['string-literal UPDATE', "SELECT 'UPDATE public.orders SET status = 1';", false],
]) {
  test(`governance: ${name} classification`, () => {
    const result = containsDataDestructiveOperations(sql);
    assert.equal(result.destructive, destructive);
    if (destructive) assert.deepEqual(result.affectedRelations, ['public.orders']);
  });
}

test('governance: migration batch digest changes with content and binds exact versions', (t) => {
  const root = tempRepo(t);
  const migration = write(root, 'supabase/migrations/20260820010000_orders.sql', 'SELECT 1;');
  const first = calculateMigrationBatch({ repoRoot: root, pendingFilePaths: [migration] });
  writeFileSync(migration, 'SELECT 2;');
  const second = calculateMigrationBatch({ repoRoot: root, pendingFilePaths: [migration] });
  assert.deepEqual(first.versions, ['20260820010000']);
  assert.notEqual(first.digest, second.digest);
});

test('governance: migration content and batch digests are stable across LF and CRLF', (t) => {
  const relativePath = 'supabase/migrations/20260820010000_orders.sql';
  const sql = ['-- line-ending regression', 'SELECT 1;', ''].join('\n');
  const lfRoot = tempRepo(t);
  const crlfRoot = tempRepo(t);
  const lfMigration = write(lfRoot, relativePath, sql);
  const crlfMigration = write(crlfRoot, relativePath, sql.replaceAll('\n', '\r\n'));

  const lfBatch = calculateMigrationBatch({ repoRoot: lfRoot, pendingFilePaths: [lfMigration] });
  const crlfBatch = calculateMigrationBatch({ repoRoot: crlfRoot, pendingFilePaths: [crlfMigration] });

  assert.equal(lfBatch.files[0].contentDigest, crlfBatch.files[0].contentDigest);
  assert.equal(lfBatch.digest, crlfBatch.digest);
});

test('governance: confirmation binds project, HEAD, versions, and digest', () => {
  const base = {
    projectRef: 'prod',
    headSha: 'a'.repeat(40),
    pendingVersions: ['20260820010000'],
    batchDigest: 'b'.repeat(64),
  };
  const token = buildDeploymentConfirmation(base);
  assert.notEqual(token, buildDeploymentConfirmation({ ...base, projectRef: 'other' }));
  assert.notEqual(token, buildDeploymentConfirmation({ ...base, headSha: 'c'.repeat(40) }));
  assert.notEqual(token, buildDeploymentConfirmation({ ...base, pendingVersions: ['20260820020000'] }));
  assert.notEqual(token, buildDeploymentConfirmation({ ...base, batchDigest: 'd'.repeat(64) }));
});

test('governance: valid on-disk backup evidence is accepted', (t) => {
  const fixture = createEvidenceFixture(t);
  const result = validateBackupEvidence({
    repoRoot: fixture.root,
    evidence: fixture.evidence,
    expectedBatch: fixture.batch,
    expectedRelations: ['public.orders'],
  });
  assert.equal(result.ok, true, result.errors.join('\n'));
});

test('governance: valid schema-only evidence is bound to on-disk backup hashes', (t) => {
  const root = tempRepo(t);
  const migration = write(root, 'supabase/migrations/20260821142623_t4.sql', 'BEGIN; GRANT SELECT ON public.widgets TO authenticated; COMMIT;');
  const batch = calculateMigrationBatch({ repoRoot: root, pendingFilePaths: [migration] });
  const schemaPath = '.backups/run/schema.sql';
  const dataPath = '.backups/run/data.sql';
  write(root, schemaPath, 'CREATE TABLE public.widgets (id bigint);');
  write(root, dataPath, 'COPY public.widgets (id) FROM stdin;\n1\n\\.\n');
  const evidence = {
    schemaVersion: 2,
    recoveryMode: 'high_risk_schema_only',
    projectRef: 'prod',
    batchDigest: batch.digest,
    pendingMigrationVersions: batch.versions,
    migrationFiles: batch.files.map(({ version, filename, contentDigest }) => ({ version, filename, contentDigest })),
    immutableThrough: '20260819030000',
    baselineFingerprint: 'b'.repeat(64),
    backup: {
      sourcePath: '.backups/run', sourceProjectRef: 'prod', sourceMatch: true,
      capturedAt: '2026-08-13T10:25:43Z',
      artifacts: [
        { path: schemaPath, sha256: sha256('CREATE TABLE public.widgets (id bigint);') },
        { path: dataPath, sha256: sha256('COPY public.widgets (id) FROM stdin;\n1\n\\.\n') },
      ],
      applicationRestoreInputs: { schemaPath, dataPath },
    },
    affectedRelationsCount: 0,
    destructiveAnalysis: { destructive: false, dataMutating: false, findings: [] },
    applicationRestore: { status: 'passed', coreSchema: true, businessData: true, unknownErrors: 0, applicationFailures: 0 },
    managedGaps: [{ classification: 'SUPABASE_MANAGED_EXPECTED_GAP', schema: 'auth', relation: 'users' }],
    isolatedReplay: { status: 'passed', migrationVersion: batch.versions[0] },
    migrationAudit: { status: 'passed' },
    t4Conflicts: 0,
    operatorApproval: { status: 'APPROVED', by: 'operator', at: '2026-08-24T00:00:00Z', statement: 'Approved.' },
  };
  const options = {
    repoRoot: root, evidence, expectedBatch: batch, expectedRelations: [], expectedProjectRef: 'prod',
    expectedImmutableThrough: '20260819030000', expectedBaselineFingerprint: 'b'.repeat(64),
  };
  assert.equal(validateBackupEvidence(options).ok, true);
  write(root, dataPath, 'mutated');
  const mutated = validateBackupEvidence(options);
  assert.equal(mutated.ok, false);
  assert.match(mutated.errors.join('\n'), /hash mismatch/iu);
});

test('governance: manually edited restore metadata is rejected even when its file checksum is updated', (t) => {
  const fixture = createEvidenceFixture(t);
  const restorePath = '.backups/run/restore-validation.json';
  const restore = JSON.parse(readFileSync(path.join(fixture.root, restorePath), 'utf8'));
  restore.restoredRelations = [{ relation: 'public.orders', rowCount: 99 }];
  const edited = JSON.stringify(restore);
  write(fixture.root, restorePath, edited);
  fixture.evidence.restoreValidation.artifactSha256 = sha256(edited);
  const result = validateBackupEvidence({
    repoRoot: fixture.root,
    evidence: fixture.evidence,
    expectedBatch: fixture.batch,
    expectedRelations: ['public.orders'],
  });
  assert.equal(result.ok, false);
  assert.match(result.errors.join('\n'), /signature/iu);
});

test('governance: backup artifact mutation after restore validation is rejected', (t) => {
  const fixture = createEvidenceFixture(t);
  write(fixture.root, '.backups/run/orders.sql', 'insert into public.orders values (2);');
  const result = validateBackupEvidence({
    repoRoot: fixture.root,
    evidence: fixture.evidence,
    expectedBatch: fixture.batch,
    expectedRelations: ['public.orders'],
  });
  assert.equal(result.ok, false);
  assert.match(result.errors.join('\n'), /checksum/iu);
});

test('governance: repository restore workflow rejects caller-provided restored snapshots', (t) => {
  const root = tempRepo(t);
  write(root, '.backups/run/widgets.sql', 'backup');
  write(root, '.backups/run/widgets.json', '[{"id":1}]');
  write(root, '.backups/run/restored-widgets.json', '[{"id":1}]');
  const manifest = {
    batchDigest: 'a'.repeat(64),
    affectedRelations: ['public.widgets'],
    artifactPaths: ['.backups/run/widgets.sql', '.backups/run/widgets.json'],
    comparisons: [{
      relation: 'public.widgets',
      backupJsonPath: '.backups/run/widgets.json',
      restoredJsonPath: '.backups/run/restored-widgets.json',
    }],
  };
  assert.throws(
    () => generateRestoreValidation({ repoRoot: root, manifest }),
    /caller-provided restored|not accepted/iu,
  );
});

test('governance: repository restore workflow rejects an unrelated backup relabeled as the affected relation', (t) => {
  const root = tempRepo(t);
  write(root, '.backups/run/users.sql', 'CREATE TABLE public.users (id bigint); INSERT INTO public.users VALUES (1);');
  const manifest = {
    batchDigest: 'a'.repeat(64),
    affectedRelations: ['public.employees'],
    artifactPaths: ['.backups/run/users.sql'],
  };
  assert.throws(
    () => generateRestoreValidation({ repoRoot: root, manifest }),
    /public\.employees|restored relation/iu,
  );
});

test('governance: repository restore workflow restores SQL and queries the affected relation itself', (t) => {
  const root = tempRepo(t);
  write(root, '.backups/run/widgets.sql', [
    'CREATE TABLE public.widgets (id bigint PRIMARY KEY, name text NOT NULL);',
    "INSERT INTO public.widgets VALUES (1, 'one'), (2, 'two');",
  ].join('\n'));
  const artifact = generateRestoreValidation({
    repoRoot: root,
    manifest: {
      batchDigest: 'a'.repeat(64),
      affectedRelations: ['public.widgets'],
      artifactPaths: ['.backups/run/widgets.sql'],
    },
  });
  assert.equal(artifact.status, 'passed');
  assert.equal(artifact.restoredRelations[0].relation, 'public.widgets');
  assert.equal(artifact.restoredRelations[0].rowCount, 2);
  assert.match(artifact.signature, /^[0-9a-f]{64}$/u);
});

for (const [name, mutate, errorPattern] of [
  ['traversal path', (f) => { f.evidence.artifacts[0].path = '../outside.sql'; }, /approved backup root/iu],
  ['absolute outside path', (f) => { f.evidence.artifacts[0].path = path.resolve(f.root, '..', 'outside.sql'); }, /approved backup root/iu],
  ['unrelated backup', (f) => { f.evidence.affectedRelations = ['public.users']; }, /affected relations/iu],
  ['batch digest mismatch', (f) => { f.evidence.batchDigest = 'f'.repeat(64); }, /batch digest/iu],
  ['affected-table mismatch', (f) => { f.evidence.artifacts[0].rowCounts = { 'public.users': 1 }; }, /row count/iu],
  ['missing file', (f) => { f.evidence.artifacts[0].path = '.backups/run/missing.sql'; }, /does not exist/iu],
  ['bad checksum', (f) => { f.evidence.artifacts[0].sha256 = '0'.repeat(64); }, /checksum/iu],
  ['fabricated restore boolean', (f) => { f.evidence.restoreValidation = { pass: true }; }, /restore-validation artifact/iu],
]) {
  test(`governance: backup evidence rejects ${name}`, (t) => {
    const fixture = createEvidenceFixture(t);
    mutate(fixture);
    const result = validateBackupEvidence({
      repoRoot: fixture.root,
      evidence: fixture.evidence,
      expectedBatch: fixture.batch,
      expectedRelations: ['public.orders'],
    });
    assert.equal(result.ok, false);
    assert.match(result.errors.join('\n'), errorPattern);
  });
}

test('governance: backup evidence rejects a symlink escape', (t) => {
  const fixture = createEvidenceFixture(t);
  const outside = write(fixture.root, 'outside/escape.sql', 'outside');
  const link = path.join(fixture.root, '.backups', 'run', 'escape-dir');
  symlinkSync(path.dirname(outside), link, 'junction');
  fixture.evidence.artifacts[0] = {
    path: '.backups/run/escape-dir/escape.sql',
    sha256: sha256('outside'),
    rowCounts: { 'public.orders': 1 },
  };
  const result = validateBackupEvidence({
    repoRoot: fixture.root,
    evidence: fixture.evidence,
    expectedBatch: fixture.batch,
    expectedRelations: ['public.orders'],
  });
  assert.equal(result.ok, false);
  assert.match(result.errors.join('\n'), /symlink|approved backup root/iu);
});

const blockedFixtures = [
  ['root package npx', 'package.json', JSON.stringify({ scripts: { deploy: 'npx supabase db push --linked' } })],
  ['frontend package direct push', 'frontend/package.json', JSON.stringify({ scripts: { deploy: 'supabase db push --linked' } })],
  ['nested tools package direct push', 'packages/tools/package.json', JSON.stringify({ scripts: { deploy: 'supabase db push --linked' } })],
  ['nested workspace package npx', 'packages/worker/package.json', JSON.stringify({ scripts: { deploy: 'npx supabase db push --linked' } })],
  ['package npx --yes', 'package.json', JSON.stringify({ scripts: { deploy: 'npx --yes supabase db push --linked' } })],
  ['package npx --package', 'package.json', JSON.stringify({ scripts: { deploy: 'npx --package supabase supabase db push --linked' } })],
  ['package npx inferred binary', 'package.json', JSON.stringify({ scripts: { deploy: 'npx --yes --package=supabase db push --linked' } })],
  ['api exec', 'api/tool.mjs', "exec('supabase db push --linked');"],
  ['server argv', 'server/script.js', "spawnSync('supabase', ['db', 'push', '--linked']);"],
  ['frontend TypeScript execFile', 'frontend/scripts/deploy.ts', "execFile('./node_modules/.bin/supabase', ['db', 'push']);"],
  ['Supabase function npx argv', 'supabase/functions/test/index.ts', "spawn('npx', ['--yes', 'supabase', 'db', 'push']);"],
  ['Supabase one-off operator instruction', 'supabase/oneoff/example.sql', '-- Operator deployment command: npx supabase db push --linked'],
  ['exact wrapper call outside governed location', 'api/copied-wrapper.mjs', "const push = runtime.runSupabase(['db', 'push', '--linked']);"],
  ['spawn argv', 'scripts/run.mjs', "spawn('supabase', ['db', 'push', '--linked']);"],
  ['spawn shell command', 'scripts/run.mjs', "spawn('supabase db push --linked', { shell: true });"],
  ['spawnSync shell command', 'scripts/run.mjs', "spawnSync('supabase db push --linked', { shell: true });"],
  ['spawnSync npx --yes argv', 'scripts/run.mjs', "spawnSync('npx', ['--yes', 'supabase', 'db', 'push']);"],
  ['spawn npx -y argv', 'scripts/run.mjs', "spawn('npx', ['-y', 'supabase', 'db', 'push']);"],
  ['spawn npx package argv', 'scripts/run.mjs', "spawn('npx', ['--package', 'supabase', 'db', 'push']);"],
  ['execFile path-qualified', 'scripts/run.cjs', "execFile('/opt/bin/supabase', ['db', 'push']);"],
  ['execFile Windows path-qualified', 'scripts/run.cjs', "execFile('C:\\\\tools\\\\supabase.exe', ['db', 'push']);"],
  ['PowerShell', 'scripts/run.ps1', '& supabase db push --linked'],
  ['multiline shell', 'scripts/run.sh', 'supabase db \\\n  push --linked'],
  ['Bash script', 'tools/deploy.bash', 'npx --yes supabase db push --linked'],
  ['Zsh script', 'tools/deploy.zsh', 'supabase db push --linked'],
  ['CMD script', 'tools/deploy.cmd', 'supabase.exe db push --linked'],
  ['batch script', 'tools/deploy.bat', 'npx -y supabase db push --linked'],
  ['tools PowerShell', 'tools/deploy.ps1', '& C:\\tools\\supabase.exe db push --linked'],
  ['husky hook', '.husky/pre-push', 'npx supabase migration repair 123'],
  ['workflow', '.github/workflows/deploy.yml', 'steps:\n  - run: supabase db reset --linked'],
];

for (const [name, relative, content] of blockedFixtures) {
  test(`governance scanner: rejects ${name}`, (t) => {
    const root = tempRepo(t);
    write(root, relative, content);
    const result = scanRepositoryForBlockedCommands(root);
    assert.equal(result.ok, false, `${name} bypassed scanner`);
    assert.equal(result.violations[0].file.replaceAll('\\', '/'), relative);
  });
}

test('governance scanner: permits a safe unrelated nested workspace manifest', (t) => {
  const root = tempRepo(t);
  write(root, 'packages/safe/package.json', JSON.stringify({ scripts: { test: 'node --test' } }));
  const result = scanRepositoryForBlockedCommands(root);
  assert.equal(result.ok, true, JSON.stringify(result.violations));
});

test('governance scanner: ignores excluded third-party and generated trees', (t) => {
  const root = tempRepo(t);
  for (const relative of [
    'node_modules/vendor/deploy.js',
    'frontend/dist/deploy.js',
    'server/coverage/deploy.js',
    '.agents/skills/vendor/deploy.js',
  ]) {
    write(root, relative, "exec('supabase db push --linked');");
  }
  const result = scanRepositoryForBlockedCommands(root);
  assert.equal(result.ok, true, JSON.stringify(result.violations));
});

test('governance scanner: ignores docs and permits the precise governed wrapper', (t) => {
  const root = tempRepo(t);
  write(root, 'README.md', 'Never run npx supabase db push directly.');
  write(root, 'package.json', JSON.stringify({ scripts: { deploy: 'node scripts/database/deploy-production.mjs' } }));
  write(root, 'scripts/database/deploy-production.mjs', "const push = runtime.runSupabase(['db', 'push', '--linked']);");
  const result = scanRepositoryForBlockedCommands(root);
  assert.equal(result.ok, true, JSON.stringify(result.violations));
});

test('governance scanner: rejects a second exact push call inside the governed wrapper file', (t) => {
  const root = tempRepo(t);
  write(root, 'scripts/database/deploy-production.mjs', [
    "const push = runtime.runSupabase(['db', 'push', '--linked']);",
    "runtime.runSupabase(['db', 'push', '--linked']);",
  ].join('\n'));
  const result = scanRepositoryForBlockedCommands(root);
  assert.equal(result.ok, false, 'an entire wrapper file was exempted');
});

test('governance: current repository has no blocked executable deployment command', () => {
  const result = scanRepositoryForBlockedCommands(REPO_ROOT);
  assert.equal(result.ok, true, JSON.stringify(result.violations));
});

test('governance: immutable cutoff freshness reports stale remote history', () => {
  assert.equal(checkImmutableCutoffFreshness({ policyImmutableThrough: '20260819030000', remoteLatest: '20260820010000' }).stale, true);
  assert.equal(checkImmutableCutoffFreshness({ policyImmutableThrough: '20260820010000', remoteLatest: '20260820010000' }).stale, false);
});

test('governance: real policy is not stale relative to the last known Production deployment', () => {
  const policy = JSON.parse(readFileSync(path.join(REPO_ROOT, 'supabase', 'migration-policy.json'), 'utf8'));
  const result = checkImmutableCutoffFreshness({ policyImmutableThrough: policy.immutableThrough, remoteLatest: '20260819030000' });
  assert.equal(result.stale, false, result.reason);
});
