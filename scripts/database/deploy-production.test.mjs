import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { buildDeploymentConfirmation, calculateMigrationBatch } from './deploy-guard.mjs';
import * as deploymentWrapper from './deploy-production.mjs';
import { generateRestoreValidation } from './validate-backup-restore.mjs';
import {
  RESTORE_SCHEMA_VERSION,
  RESTORE_WORKFLOW,
  restoreArtifactSignature,
  restoreKeyPath,
} from './restore-evidence.mjs';

const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const PROJECT = 'plxpehtkabmfkdlgjyin';
const HEAD = 'a'.repeat(40);
const { deploymentMessage, runProductionDeployment } = deploymentWrapper;

function write(root, relative, content) {
  const target = path.join(root, relative);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, content);
  return target;
}

function fixture(t, { sql = 'CREATE TABLE public.widgets (id bigint);', risk = 'LOW' } = {}) {
  const repoRoot = mkdtempSync(path.join(tmpdir(), 'wasla-deploy-production-'));
  t.after(() => rmSync(repoRoot, { recursive: true, force: true }));
  const migration = write(repoRoot, 'supabase/migrations/20260820010000_widgets.sql', sql);
  const batch = calculateMigrationBatch({ repoRoot, pendingFilePaths: [migration] });
  const calls = [];
  const gate = {
    exitCode: 0,
    report: {
      recommendation: risk === 'HIGH' ? 'HUMAN REVIEW REQUIRED' : 'SAFE TO PUSH',
      linked: { ref: PROJECT, verified: true },
      remote: { latest: '20260819030000' },
      pending: { files: [migration], filenames: [path.basename(migration)] },
      risk: { level: risk, findings: [] },
    },
  };
  const deps = {
    loadPolicy: () => ({ productionProjectRef: PROJECT, immutableThrough: '20260819030000' }),
    runPrepushGate: async () => gate,
    readLinkedProjectRef: () => PROJECT,
    readHeadSha: () => HEAD,
    runSupabase: (args) => {
      calls.push(args);
      if (args[0] === 'migration') {
        return {
          ok: true,
          output: 'LOCAL │ REMOTE │ TIME\n20260820010000 │ 20260820010000 │ 2026-08-20',
        };
      }
      return { ok: true, output: 'pushed' };
    },
  };
  const confirmation = buildDeploymentConfirmation({
    projectRef: PROJECT,
    headSha: HEAD,
    pendingVersions: batch.versions,
    batchDigest: batch.digest,
  });
  return { repoRoot, migration, batch, calls, gate, deps, confirmation };
}

function addValidEvidence(f) {
  const sqlPath = '.backups/run/widgets.sql';
  const backupSql = [
    'CREATE TABLE public.widgets (id bigint PRIMARY KEY);',
    'INSERT INTO public.widgets VALUES (1);',
  ].join('\n');
  write(f.repoRoot, sqlPath, backupSql);
  const artifacts = [
    { path: sqlPath, sha256: sha256(backupSql), rowCounts: { 'public.widgets': 1 } },
  ];
  const restorePath = '.backups/run/restore-validation.json';
  const runId = '22222222-2222-4222-8222-222222222222';
  const secret = Buffer.from('test-only-deployment-restore-secret');
  const restoreArtifact = {
    schemaVersion: RESTORE_SCHEMA_VERSION,
    workflow: RESTORE_WORKFLOW,
    status: 'passed',
    runId,
    generatedAt: '2026-08-20T00:00:00.000Z',
    batchDigest: f.batch.digest,
    affectedRelations: ['public.widgets'],
    backupArtifacts: [{ path: sqlPath, sha256: sha256(backupSql) }],
    restoredRelations: [{ relation: 'public.widgets', rowCount: 1 }],
  };
  restoreArtifact.signature = restoreArtifactSignature(restoreArtifact, secret);
  const restore = JSON.stringify(restoreArtifact);
  write(f.repoRoot, restoreKeyPath(runId), secret);
  write(f.repoRoot, restorePath, restore);
  const evidence = {
    schemaVersion: 1,
    pendingMigrationVersions: f.batch.versions,
    batchDigest: f.batch.digest,
    affectedRelations: ['public.widgets'],
    artifacts,
    restoreValidation: { artifactPath: restorePath, artifactSha256: sha256(restore) },
    humanAcknowledgement: { by: 'operator', at: '2026-08-20T00:00:00Z', statement: 'Approved.' },
  };
  write(f.repoRoot, '.backups/run/evidence.json', JSON.stringify(evidence));
  return { evidencePath: '.backups/run/evidence.json', restorePath };
}

function addRepositoryGeneratedEvidence(f) {
  const backupPath = '.backups/run/restorable-widgets.sql';
  const backupSql = [
    'CREATE TABLE public.widgets (id bigint PRIMARY KEY);',
    'INSERT INTO public.widgets VALUES (1);',
  ].join('\n');
  write(f.repoRoot, backupPath, backupSql);
  const restoreArtifact = generateRestoreValidation({
    repoRoot: f.repoRoot,
    manifest: {
      batchDigest: f.batch.digest,
      affectedRelations: ['public.widgets'],
      artifactPaths: [backupPath],
    },
  });
  const restorePath = '.backups/run/repository-restore-validation.json';
  const restoreText = JSON.stringify(restoreArtifact);
  write(f.repoRoot, restorePath, restoreText);
  const evidencePath = '.backups/run/repository-evidence.json';
  write(f.repoRoot, evidencePath, JSON.stringify({
    schemaVersion: 1,
    pendingMigrationVersions: f.batch.versions,
    batchDigest: f.batch.digest,
    affectedRelations: ['public.widgets'],
    artifacts: [{ path: backupPath, sha256: sha256(backupSql), rowCounts: { 'public.widgets': 1 } }],
    restoreValidation: { artifactPath: restorePath, artifactSha256: sha256(restoreText) },
    humanAcknowledgement: { by: 'operator', at: '2026-08-20T00:00:00Z', statement: 'Approved.' },
  }));
  return evidencePath;
}

function fakeSupabaseAppData(t, source) {
  const appData = mkdtempSync(path.join(tmpdir(), 'wasla supabase cli '));
  t.after(() => rmSync(appData, { recursive: true, force: true }));
  write(appData, 'npm/node_modules/supabase/dist/supabase.js', source);
  return appData;
}

test('Windows Supabase CLI executes through Node from a path containing spaces', (t) => {
  const appData = fakeSupabaseAppData(t, 'process.stdout.write(JSON.stringify(process.argv.slice(2)));');
  const args = ['db', 'push', '--dry-run', '--linked', 'path with spaces'];
  const execution = deploymentWrapper.runSupabaseCli(args, {
    platform: 'win32', appData, nodeExecutable: process.execPath, cwd: appData,
  });

  assert.equal(execution.ok, true);
  assert.deepEqual(JSON.parse(execution.output), args);
});

test('POSIX Supabase invocation preserves the executable and argument array', () => {
  const args = ['db', 'push', '--dry-run', '--linked'];

  assert.deepEqual(deploymentWrapper.resolveSupabaseInvocation(args, { platform: 'linux' }), {
    file: 'supabase',
    args,
  });
});

test('Windows Supabase invocation passes shell metacharacters as literal arguments', (t) => {
  const appData = fakeSupabaseAppData(t, 'process.stdout.write(JSON.stringify(process.argv.slice(2)));');
  const args = ['literal&value', 'pipe|value', 'caret^value', 'percent%value', 'quote"value', ';noop', '$(noop)'];
  const execution = deploymentWrapper.runSupabaseCli(args, {
    platform: 'win32', appData, nodeExecutable: process.execPath, cwd: appData,
  });

  assert.equal(execution.ok, true);
  assert.deepEqual(JSON.parse(execution.output), args);
});

test('child process launch failure returns a clear blocking error', () => {
  const missing = path.join(tmpdir(), 'wasla-command-that-does-not-exist');
  const execution = deploymentWrapper.runChildProcess({ file: missing, args: [], cwd: tmpdir() });

  assert.equal(execution.ok, false);
  assert.match(execution.output, /ENOENT|not found/iu);
});

test('non-zero Supabase exit remains a blocking result', (t) => {
  const appData = fakeSupabaseAppData(t, "process.stderr.write('simulated Supabase failure'); process.exit(7);");
  const execution = deploymentWrapper.runSupabaseCli(['db', 'push', '--linked'], {
    platform: 'win32', appData, nodeExecutable: process.execPath, cwd: appData,
  });

  assert.equal(execution.ok, false);
  assert.match(execution.output, /simulated Supabase failure/iu);
});

function addSchemaOnlyEvidence(f, approvalStatus) {
  const baselinePath = 'supabase/baseline/production-drift-baseline.json';
  write(f.repoRoot, baselinePath, JSON.stringify({ canonical_drift_hash: 'c'.repeat(64) }));
  f.deps.loadPolicy = () => ({
    productionProjectRef: PROJECT,
    immutableThrough: '20260819030000',
    approvedHistoricalDriftBaseline: baselinePath,
  });
  f.deps.validateApplicationBackup = () => ({
    status: 'passed', applicationFailures: 0, unknownErrors: 0, managedGaps: [],
  });
  const schemaPath = '.backups/run/schema.sql';
  const dataPath = '.backups/run/data.sql';
  const schema = 'CREATE TABLE public.widgets (id bigint);';
  const data = 'COPY public.widgets (id) FROM stdin;\n1\n\\.\n';
  write(f.repoRoot, schemaPath, schema);
  write(f.repoRoot, dataPath, data);
  const evidence = {
    schemaVersion: 2,
    recoveryMode: 'high_risk_schema_only',
    projectRef: PROJECT,
    batchDigest: f.batch.digest,
    pendingMigrationVersions: f.batch.versions,
    migrationFiles: f.batch.files.map(({ version, filename, contentDigest }) => ({ version, filename, contentDigest })),
    immutableThrough: '20260819030000',
    baselineFingerprint: 'c'.repeat(64),
    backup: {
      sourcePath: '.backups/run', sourceProjectRef: PROJECT, sourceMatch: true,
      capturedAt: '2026-08-13T10:25:43Z',
      artifacts: [
        { path: schemaPath, sha256: sha256(schema) },
        { path: dataPath, sha256: sha256(data) },
      ],
      applicationRestoreInputs: { schemaPath, dataPath },
    },
    affectedRelationsCount: 0,
    destructiveAnalysis: { destructive: false, dataMutating: false, findings: [] },
    applicationRestore: { status: 'passed', coreSchema: true, businessData: true, unknownErrors: 0, applicationFailures: 0 },
    managedGaps: [{ classification: 'SUPABASE_MANAGED_EXPECTED_GAP', schema: 'auth', relation: 'users' }],
    isolatedReplay: { status: 'passed', migrationVersion: f.batch.versions[0] },
    migrationAudit: { status: 'passed' },
    t4Conflicts: 0,
    operatorApproval: approvalStatus === 'APPROVED'
      ? { status: 'APPROVED', by: 'operator', at: '2026-08-24T00:00:00Z', statement: 'Approved.' }
      : { status: 'PENDING' },
  };
  const evidencePath = '.backups/run/schema-only-evidence.json';
  write(f.repoRoot, evidencePath, JSON.stringify(evidence));
  return evidencePath;
}

test('wrapper: a failed prerequisite suppresses db push', async (t) => {
  const f = fixture(t);
  f.gate.exitCode = 1;
  const result = await runProductionDeployment({ repoRoot: f.repoRoot, env: {}, deps: f.deps });
  assert.equal(result.exitCode, 1);
  assert.equal(f.calls.length, 0);
});

test('wrapper: HIGH UPDATE without acknowledgement or backup suppresses db push', async (t) => {
  const f = fixture(t, { sql: 'UPDATE public.widgets SET id = id + 1;', risk: 'HIGH' });
  const result = await runProductionDeployment({ repoRoot: f.repoRoot, env: {}, deps: f.deps });
  assert.match(result.report.failures.join('\n'), /acknowledgement/iu);
  assert.match(result.report.failures.join('\n'), /backup evidence/iu);
  assert.equal(f.calls.length, 0);
});

test('wrapper: HIGH acknowledgement without backup still suppresses db push', async (t) => {
  const f = fixture(t, { sql: 'UPDATE public.widgets SET id = id + 1;', risk: 'HIGH' });
  const env = { DEPLOY_HIGH_RISK_ACK: 'ACKNOWLEDGED' };
  const result = await runProductionDeployment({ repoRoot: f.repoRoot, env, deps: f.deps });
  assert.match(result.report.failures.join('\n'), /backup evidence/iu);
  assert.equal(f.calls.length, 0);
});

test('wrapper: HIGH acknowledgement with fabricated backup evidence suppresses db push', async (t) => {
  const f = fixture(t, { sql: 'UPDATE public.widgets SET id = id + 1;', risk: 'HIGH' });
  write(f.repoRoot, '.backups/run/fake-evidence.json', JSON.stringify({
    schemaVersion: 1,
    pendingMigrationVersions: f.batch.versions,
    batchDigest: f.batch.digest,
    affectedRelations: ['public.widgets'],
    artifacts: [],
    restoreValidation: { pass: true },
    humanAcknowledgement: { by: 'operator', at: 'now', statement: 'fake' },
  }));
  const result = await runProductionDeployment({
    repoRoot: f.repoRoot,
    env: {
      DEPLOY_HIGH_RISK_ACK: 'ACKNOWLEDGED',
      BACKUP_EVIDENCE_PATH: '.backups/run/fake-evidence.json',
    },
    deps: f.deps,
  });
  assert.equal(result.exitCode, 1);
  assert.equal(f.calls.length, 0);
});

test('wrapper: HIGH valid backup with edited restore metadata suppresses db push', async (t) => {
  const f = fixture(t, { sql: 'UPDATE public.widgets SET id = id + 1;', risk: 'HIGH' });
  const { evidencePath, restorePath } = addValidEvidence(f);
  const restore = JSON.parse(readFileSync(path.join(f.repoRoot, restorePath), 'utf8'));
  restore.restoredRelations[0].rowCount = 99;
  const editedRestore = JSON.stringify(restore);
  write(f.repoRoot, restorePath, editedRestore);
  const evidence = JSON.parse(readFileSync(path.join(f.repoRoot, evidencePath), 'utf8'));
  evidence.restoreValidation.artifactSha256 = sha256(editedRestore);
  write(f.repoRoot, evidencePath, JSON.stringify(evidence));
  const result = await runProductionDeployment({
    repoRoot: f.repoRoot,
    env: {
      DEPLOY_HIGH_RISK_ACK: 'ACKNOWLEDGED',
      BACKUP_EVIDENCE_PATH: evidencePath,
    },
    deps: f.deps,
  });
  assert.match(result.report.failures.join('\n'), /signature/iu);
  assert.equal(f.calls.length, 0);
});

test('wrapper: locally re-signed false restore metadata is rejected by replaying the backup', async (t) => {
  const f = fixture(t, { sql: 'UPDATE public.widgets SET id = id + 1;', risk: 'HIGH' });
  const { evidencePath, restorePath } = addValidEvidence(f);
  const restore = JSON.parse(readFileSync(path.join(f.repoRoot, restorePath), 'utf8'));
  const replacementSecret = Buffer.from('attacker-controlled-replacement-secret');
  restore.restoredRelations[0].rowCount = 99;
  restore.restoredRelations.push({ relation: 'public.widgets', rowCount: 1 });
  restore.signature = restoreArtifactSignature(restore, replacementSecret);
  const editedRestore = JSON.stringify(restore);
  write(f.repoRoot, restoreKeyPath(restore.runId), replacementSecret);
  write(f.repoRoot, restorePath, editedRestore);
  const evidence = JSON.parse(readFileSync(path.join(f.repoRoot, evidencePath), 'utf8'));
  evidence.artifacts[0].rowCounts['public.widgets'] = 99;
  evidence.restoreValidation.artifactSha256 = sha256(editedRestore);
  write(f.repoRoot, evidencePath, JSON.stringify(evidence));
  const result = await runProductionDeployment({
    repoRoot: f.repoRoot,
    env: {
      DEPLOY_HIGH_RISK_ACK: 'ACKNOWLEDGED',
      BACKUP_EVIDENCE_PATH: evidencePath,
    },
    deps: f.deps,
  });
  assert.match(result.report.failures.join('\n'), /replay|restored row count/iu);
  assert.equal(f.calls.length, 0);
});

test('wrapper: valid HIGH evidence and acknowledgement can reach exact final confirmation', async (t) => {
  const f = fixture(t, { sql: 'UPDATE public.widgets SET id = id + 1;', risk: 'HIGH' });
  const { evidencePath } = addValidEvidence(f);
  const env = { DEPLOY_HIGH_RISK_ACK: 'ACKNOWLEDGED', BACKUP_EVIDENCE_PATH: evidencePath };
  const result = await runProductionDeployment({ repoRoot: f.repoRoot, env, deps: f.deps });
  assert.equal(result.status, 'READY_FOR_CONFIRMATION');
  assert.equal(result.report.steps.confirmation.required, f.confirmation);
  assert.equal(f.calls.length, 0);
});

test('wrapper: repository-restored HIGH evidence and acknowledgement reach final confirmation', async (t) => {
  const f = fixture(t, { sql: 'UPDATE public.widgets AS target SET id = id + 1;', risk: 'HIGH' });
  const evidencePath = addRepositoryGeneratedEvidence(f);
  const result = await runProductionDeployment({
    repoRoot: f.repoRoot,
    env: { DEPLOY_HIGH_RISK_ACK: 'ACKNOWLEDGED', BACKUP_EVIDENCE_PATH: evidencePath },
    deps: f.deps,
  });
  assert.equal(result.status, 'READY_FOR_CONFIRMATION');
  assert.equal(result.report.steps.backupEvidence.pass, true);
  assert.equal(f.calls.length, 0);
});

test('wrapper: schema-only candidate without operator approval is blocked', async (t) => {
  const f = fixture(t, { sql: 'GRANT SELECT ON public.widgets TO authenticated;', risk: 'HIGH' });
  f.gate.report.risk.findings = [{ label: 'GRANT' }];
  const evidencePath = addSchemaOnlyEvidence(f, 'PENDING');
  const result = await runProductionDeployment({
    repoRoot: f.repoRoot,
    env: { DEPLOY_HIGH_RISK_ACK: 'ACKNOWLEDGED', BACKUP_EVIDENCE_PATH: evidencePath },
    deps: f.deps,
  });
  assert.match(result.report.failures.join('\n'), /operator approval/iu);
  assert.equal(f.calls.length, 0);
});

test('wrapper: approved schema-only evidence replays backup and reaches confirmation', async (t) => {
  const f = fixture(t, { sql: 'GRANT SELECT ON public.widgets TO authenticated;', risk: 'HIGH' });
  f.gate.report.risk.findings = [{ label: 'GRANT' }];
  const evidencePath = addSchemaOnlyEvidence(f, 'APPROVED');
  const result = await runProductionDeployment({
    repoRoot: f.repoRoot,
    env: { DEPLOY_HIGH_RISK_ACK: 'ACKNOWLEDGED', BACKUP_EVIDENCE_PATH: evidencePath },
    deps: f.deps,
  });
  assert.equal(result.status, 'READY_FOR_CONFIRMATION');
  assert.equal(result.report.steps.applicationRestoreReplay.pass, true);
  assert.equal(f.calls.length, 0);
});

test('wrapper: reviewed conflicts reach confirmation only when evidence matches the live gate', async (t) => {
  const f = fixture(t, { sql: 'GRANT SELECT ON public.widgets TO authenticated;', risk: 'HIGH' });
  f.gate.report.risk.findings = [{ label: 'GRANT' }];
  const evidencePath = addSchemaOnlyEvidence(f, 'APPROVED');
  const approval = {
    classification: 'APPROVED_PENDING_MIGRATION_CONFLICT',
    section: 'routines', id: 'private|check_access()', kind: 'field', field: 'routine_body',
    local_fingerprint: '1'.repeat(64), remote_fingerprint: '2'.repeat(64),
    historicalBoundaryFingerprint: '3'.repeat(64), actualBeforeFingerprint: '2'.repeat(64), futureAfterFingerprint: '1'.repeat(64),
    projectRef: PROJECT, immutableThrough: '20260819030000', batchDigest: f.batch.digest,
    targetMigration: f.batch.files[0].filename, targetMigrationContentDigest: f.batch.files[0].contentDigest,
  };
  f.gate.report.drift = { approvedPendingConflicts: [approval] };
  const evidence = JSON.parse(readFileSync(path.join(f.repoRoot, evidencePath), 'utf8'));
  Object.assign(evidence, { t4Conflicts: 1, pendingConflicts: 1, unapprovedPendingConflicts: 0, approvedPendingConflicts: [approval] });
  write(f.repoRoot, evidencePath, JSON.stringify(evidence));
  const input = { repoRoot: f.repoRoot, env: { DEPLOY_HIGH_RISK_ACK: 'ACKNOWLEDGED', BACKUP_EVIDENCE_PATH: evidencePath }, deps: f.deps };
  const result = await runProductionDeployment(input);
  assert.equal(result.status, 'READY_FOR_CONFIRMATION');
  assert.equal(f.calls.length, 0);
  f.gate.report.drift.approvedPendingConflicts = [{ ...approval, actualBeforeFingerprint: '4'.repeat(64) }];
  const stale = await runProductionDeployment(input);
  assert.equal(stale.report.steps.backupEvidence.pass, false);
  assert.equal(f.calls.length, 0);
  f.gate.report.drift.approvedPendingConflicts = [approval];
  f.deps.beforeFinalVerification = () => {
    f.gate.report.drift.approvedPendingConflicts = [{ ...approval, historicalBoundaryFingerprint: '5'.repeat(64) }];
  };
  const raced = await runProductionDeployment({ ...input, env: { ...input.env, DEPLOY_CONFIRMATION: f.confirmation } });
  assert.match(raced.report.failures.join('\n'), /batch changed/iu);
  assert.equal(f.calls.length, 0);
});

test('wrapper: data-mutating HIGH batch rejects approved schema-only evidence', async (t) => {
  const f = fixture(t, { sql: 'UPDATE public.widgets SET id = id + 1;', risk: 'HIGH' });
  const evidencePath = addSchemaOnlyEvidence(f, 'APPROVED');
  const result = await runProductionDeployment({
    repoRoot: f.repoRoot,
    env: { DEPLOY_HIGH_RISK_ACK: 'ACKNOWLEDGED', BACKUP_EVIDENCE_PATH: evidencePath },
    deps: f.deps,
  });
  assert.match(result.report.failures.join('\n'), /recovery mode/iu);
  assert.equal(result.report.steps.applicationRestoreReplay, undefined);
  assert.equal(f.calls.length, 0);
});

test('wrapper: fresh project identity change after prepush suppresses db push', async (t) => {
  const f = fixture(t);
  f.deps.readLinkedProjectRef = () => 'another-project';
  const env = { DEPLOY_CONFIRMATION: f.confirmation };
  const result = await runProductionDeployment({ repoRoot: f.repoRoot, env, deps: f.deps });
  assert.match(result.report.failures.join('\n'), /does not match/iu);
  assert.equal(f.calls.length, 0);
});

test('wrapper: confirmation from a previous batch cannot authorize changed migration content', async (t) => {
  const f = fixture(t);
  const previous = f.confirmation;
  writeFileSync(f.migration, 'CREATE TABLE public.widgets (id bigint, name text);');
  const result = await runProductionDeployment({
    repoRoot: f.repoRoot,
    env: { DEPLOY_CONFIRMATION: previous },
    deps: f.deps,
  });
  assert.equal(result.status, 'READY_FOR_CONFIRMATION');
  assert.notEqual(result.report.steps.confirmation.required, previous);
  assert.equal(f.calls.length, 0);
});

test('wrapper: migration modified after evidence generation fails final batch recheck', async (t) => {
  const f = fixture(t, { sql: 'UPDATE public.widgets SET id = id + 1;', risk: 'HIGH' });
  const { evidencePath } = addValidEvidence(f);
  f.deps.beforeFinalVerification = () => writeFileSync(f.migration, 'UPDATE public.widgets SET id = id + 2;');
  const result = await runProductionDeployment({
    repoRoot: f.repoRoot,
    env: {
      DEPLOY_HIGH_RISK_ACK: 'ACKNOWLEDGED',
      BACKUP_EVIDENCE_PATH: evidencePath,
      DEPLOY_CONFIRMATION: f.confirmation,
    },
    deps: f.deps,
  });
  assert.match(result.report.failures.join('\n'), /batch changed/iu);
  assert.equal(f.calls.length, 0);
});

test('wrapper: a new migration introduced after confirmation suppresses db push', async (t) => {
  const f = fixture(t);
  const newMigration = path.join(f.repoRoot, 'supabase/migrations/20260820020000_unconfirmed.sql');
  f.deps.beforeFinalVerification = () => {
    writeFileSync(newMigration, 'CREATE TABLE public.unconfirmed (id bigint);');
    f.gate.report.pending.files = [f.migration, newMigration];
    f.gate.report.pending.filenames = [path.basename(f.migration), path.basename(newMigration)];
  };
  const result = await runProductionDeployment({
    repoRoot: f.repoRoot,
    env: { DEPLOY_CONFIRMATION: f.confirmation },
    deps: f.deps,
  });
  assert.equal(result.status, 'BATCH_CHANGED');
  assert.match(result.report.failures.join('\n'), /batch changed/iu);
  assert.equal(f.calls.length, 0);
});

test('wrapper: a migration deleted after confirmation suppresses db push', async (t) => {
  const f = fixture(t);
  f.deps.beforeFinalVerification = () => {
    rmSync(f.migration);
    f.gate.report.pending.files = [];
    f.gate.report.pending.filenames = [];
  };
  const result = await runProductionDeployment({
    repoRoot: f.repoRoot,
    env: { DEPLOY_CONFIRMATION: f.confirmation },
    deps: f.deps,
  });
  assert.equal(result.status, 'BATCH_CHANGED');
  assert.match(result.report.failures.join('\n'), /batch changed/iu);
  assert.equal(f.calls.length, 0);
});

test('wrapper: a migration renamed after confirmation suppresses db push', async (t) => {
  const f = fixture(t);
  const renamedMigration = path.join(f.repoRoot, 'supabase/migrations/20260820010000_renamed.sql');
  f.deps.beforeFinalVerification = () => {
    writeFileSync(renamedMigration, readFileSync(f.migration));
    rmSync(f.migration);
    f.gate.report.pending.files = [renamedMigration];
    f.gate.report.pending.filenames = [path.basename(renamedMigration)];
  };
  const result = await runProductionDeployment({
    repoRoot: f.repoRoot,
    env: { DEPLOY_CONFIRMATION: f.confirmation },
    deps: f.deps,
  });
  assert.equal(result.status, 'BATCH_CHANGED');
  assert.match(result.report.failures.join('\n'), /batch changed/iu);
  assert.equal(f.calls.length, 0);
});

test('wrapper: remote migration state change after confirmation suppresses db push', async (t) => {
  const f = fixture(t);
  f.deps.beforeFinalVerification = () => {
    f.gate.report.remote.latest = '20260820020000';
  };
  const result = await runProductionDeployment({
    repoRoot: f.repoRoot,
    env: { DEPLOY_CONFIRMATION: f.confirmation },
    deps: f.deps,
  });
  assert.equal(result.status, 'BATCH_CHANGED');
  assert.match(result.report.failures.join('\n'), /batch changed/iu);
  assert.equal(f.calls.length, 0);
});

test('wrapper: repository HEAD change after confirmation suppresses db push', async (t) => {
  const f = fixture(t);
  let reads = 0;
  f.deps.readHeadSha = () => (++reads === 1 ? HEAD : 'b'.repeat(40));
  const result = await runProductionDeployment({
    repoRoot: f.repoRoot,
    env: { DEPLOY_CONFIRMATION: f.confirmation },
    deps: f.deps,
  });
  assert.equal(result.exitCode, 1);
  assert.match(result.report.failures.join('\n'), /HEAD changed/iu);
  assert.equal(f.calls.length, 0);
});

test('wrapper: db push runs only after every gate passes', async (t) => {
  const f = fixture(t);
  const result = await runProductionDeployment({
    repoRoot: f.repoRoot,
    env: { DEPLOY_CONFIRMATION: f.confirmation },
    deps: f.deps,
  });
  assert.equal(result.status, 'POLICY_UPDATE_REQUIRED_AFTER_DEPLOYMENT');
  assert.deepEqual(f.calls[0], ['db', 'push', '--linked']);
  assert.deepEqual(f.calls[1], ['migration', 'list', '--linked']);
});

test('wrapper: non-zero Supabase push stops before post-push history verification', async (t) => {
  const f = fixture(t);
  f.deps.runSupabase = (args) => {
    f.calls.push(args);
    return { ok: false, output: 'simulated Supabase push failure' };
  };
  const result = await runProductionDeployment({
    repoRoot: f.repoRoot,
    env: { DEPLOY_CONFIRMATION: f.confirmation },
    deps: f.deps,
  });

  assert.equal(result.exitCode, 1);
  assert.equal(result.report.deployment.pushCompleted, false);
  assert.deepEqual(f.calls, [['db', 'push', '--linked']]);
  assert.match(result.report.failures.join('\n'), /simulated Supabase push failure/iu);
});

test('wrapper: a post-push remote migration beyond immutableThrough requires policy update', async (t) => {
  const f = fixture(t);
  const result = await runProductionDeployment({
    repoRoot: f.repoRoot,
    env: { DEPLOY_CONFIRMATION: f.confirmation },
    deps: f.deps,
  });
  assert.equal(result.exitCode, 1);
  assert.equal(result.status, 'POLICY_UPDATE_REQUIRED_AFTER_DEPLOYMENT');
  assert.match(result.report.failures.join('\n'), /POLICY UPDATE REQUIRED/u);
  assert.match(deploymentMessage(result), /DATABASE DEPLOYMENT COMPLETE/iu);
  assert.match(deploymentMessage(result), /POST-DEPLOY POLICY UPDATE REQUIRED/iu);
});

test('wrapper: stale cutoff before push never claims deployment completion', async (t) => {
  const f = fixture(t);
  f.gate.report.remote.latest = '20260820010000';
  const result = await runProductionDeployment({ repoRoot: f.repoRoot, env: {}, deps: f.deps });
  assert.equal(result.status, 'POLICY_UPDATE_REQUIRED_BEFORE_DEPLOYMENT');
  assert.equal(f.calls.length, 0);
  assert.doesNotMatch(deploymentMessage(result), /DEPLOYMENT COMPLETE/iu);
  assert.match(deploymentMessage(result), /DEPLOYMENT BLOCKED/iu);
});

test('wrapper: unchanged cutoff produces a fully synchronized deployment result', async (t) => {
  const f = fixture(t);
  f.deps.loadPolicy = () => ({ productionProjectRef: PROJECT, immutableThrough: '20260820010000' });
  const result = await runProductionDeployment({
    repoRoot: f.repoRoot,
    env: { DEPLOY_CONFIRMATION: f.confirmation },
    deps: f.deps,
  });
  assert.equal(result.exitCode, 0);
  assert.equal(result.status, 'DEPLOYED');
});
