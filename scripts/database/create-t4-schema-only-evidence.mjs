#!/usr/bin/env node

import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadPolicy } from '../baseline/bootstrap-fresh-db.mjs';
import { splitSqlStatements } from '../check-migration-history.mjs';
import {
  calculateMigrationBatch,
  maskSqlNonExecutableText,
  scanPendingFilesForDataLoss,
} from './deploy-guard.mjs';
import { validateApplicationBackup } from './application-backup-restore.mjs';
import { runPrepushGate } from './prepush-gate.mjs';
import { parseMigrationListOutput } from './prepush-gate-lib.mjs';
import { scanPendingMigrationRisk } from './prepush-sql-risk.mjs';
import {
  RECOVERY_MODES,
  determineRecoveryMode,
  validateSchemaOnlyEvidence,
} from './schema-only-recovery.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PROJECT_REF = 'plxpehtkabmfkdlgjyin';
const T4_VERSION = '20260821142623';
const T4_FILENAME = `${T4_VERSION}_telegram_t4_control_center.sql`;
const EXPECTED_BATCH = '417b52a681331db1520b39502b4c96030884d5f141f98b90f0bae086e47abc97';
const EXPECTED_MIGRATION_HASH = '03e3f3c8f5cd818c97416cc8fb713227a10a47d83110a0ac1facfa2172e729f6';
const BACKUP_ROOT = '.backups/pre-permissions-production-2026-08-13';
const SOURCE_REVIEW = 'docs/archive/permissions/2026-08-13/PER_USER_PERMISSIONS_PRE_PRODUCTION_REVIEW.md';
const DEFAULT_OUTPUT = `.backups/t4-schema-only/${T4_VERSION}-evidence-candidate.json`;
const sha256 = (content) => createHash('sha256').update(content).digest('hex');

function fail(message) {
  throw new Error(message);
}

function relativeArtifact(relativePath) {
  const absolutePath = path.resolve(REPO_ROOT, relativePath);
  if (!existsSync(absolutePath)) fail(`Backup artifact does not exist: ${relativePath}`);
  const content = readFileSync(absolutePath);
  return {
    path: relativePath.replaceAll('\\', '/'),
    sha256: sha256(content),
    sizeBytes: content.length,
    capturedAt: statSync(absolutePath).mtime.toISOString(),
  };
}

function validateSourceReview(artifacts) {
  const review = readFileSync(path.resolve(REPO_ROOT, SOURCE_REVIEW), 'utf8');
  if (!review.includes(PROJECT_REF) || !review.includes('supabase db dump --linked')) return false;
  return artifacts.every((artifact) => review.includes(artifact.path)
    && review.includes(artifact.sha256));
}

function approvedBaseline(policy) {
  const baseline = JSON.parse(readFileSync(path.resolve(REPO_ROOT, policy.approvedHistoricalDriftBaseline), 'utf8'));
  if (baseline.status !== 'approved' || baseline.project_ref !== PROJECT_REF) fail('Approved drift baseline is not bound to Production.');
  if (baseline.baseline_through_migration !== policy.immutableThrough) fail('Approved drift baseline boundary mismatch.');
  return baseline;
}

function runMigrationAudit() {
  const result = spawnSync(process.execPath, ['scripts/check-migration-history.mjs'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    stdio: 'pipe',
  });
  return { status: result.status === 0 ? 'passed' : 'failed' };
}

function assertGate(gate, policy, baseline) {
  const report = gate.report;
  if (gate.exitCode !== 0) fail('Pre-push governance gate did not pass.');
  if (report.linked?.ref !== PROJECT_REF || report.linked?.verified !== true) fail('Linked project is not verified Production.');
  if (JSON.stringify(report.pending?.filenames) !== JSON.stringify([T4_FILENAME])) fail('Pending migration list is not exactly T4.');
  if (report.risk?.level !== 'HIGH') fail('T4 risk level is not HIGH.');
  if (report.localReplay?.pass !== true || !(report.localReplay.extraMigrationVersions ?? []).includes(T4_VERSION)) {
    fail('T4 isolated migration replay did not pass.');
  }
  if (!(Number(report.localReplay.pgTapPassed) > 0)) fail('T4 SQL/RLS pgTAP checks did not pass.');
  if (report.dryRun?.pass !== true) fail('Supabase dry-run did not pass.');
  if (report.drift?.baseline?.status !== 'MATCH') fail('Production drift baseline does not match.');
  if (report.drift?.newMaterialCount !== 0) fail('New material drift is non-zero.');
  if ((report.drift?.pendingConflicts ?? []).length !== 0) fail('T4 migration conflicts are non-zero.');
  if ((report.drift?.baselineDifferences ?? []).length !== baseline.drift_count) fail('Historical drift count changed.');
  if (policy.immutableThrough !== '20260819030000') fail('Immutable migration boundary changed.');
}

function exactBatch(pendingPaths) {
  const batch = calculateMigrationBatch({ repoRoot: REPO_ROOT, pendingFilePaths: pendingPaths });
  if (batch.digest !== EXPECTED_BATCH) fail('T4 batch fingerprint changed.');
  if (batch.files[0]?.contentDigest !== EXPECTED_MIGRATION_HASH) fail('T4 migration hash changed.');
  return batch;
}

function migrationIsTransactional(filePath) {
  const statements = splitSqlStatements(maskSqlNonExecutableText(readFileSync(filePath, 'utf8')))
    .map((statement) => statement.replace(/\s+/gu, ' ').trim().replace(/;$/u, '').toUpperCase())
    .filter(Boolean);
  return statements[0] === 'BEGIN' && statements.at(-1) === 'COMMIT';
}

function recoveryAnalysis(pendingPaths, risk) {
  const dataLossFindings = scanPendingFilesForDataLoss(pendingPaths);
  const affectedRelations = [...new Set(dataLossFindings.flatMap((finding) => finding.affectedRelations))];
  const recovery = determineRecoveryMode({
    riskLevel: risk.overall,
    affectedRelations,
    dataLossFindings,
    destructiveFindings: dataLossFindings.flatMap((finding) => finding.findings),
    riskFindings: risk.findings,
  });
  if (!recovery.allowed || recovery.mode !== RECOVERY_MODES.HIGH_RISK_SCHEMA_ONLY) {
    fail(`T4 is not eligible for schema-only recovery: ${recovery.reasons.join(', ')}`);
  }
  return { dataLossFindings, affectedRelations };
}

function uniqueManagedGaps(gaps) {
  const unique = new Map();
  for (const gap of gaps) {
    const normalized = {
      classification: 'SUPABASE_MANAGED_EXPECTED_GAP',
      phase: gap.phase,
      schema: gap.schema,
      relation: gap.relation,
      kind: gap.kind,
    };
    unique.set(JSON.stringify(normalized), normalized);
  }
  return [...unique.values()];
}

function applicationRestore() {
  return validateApplicationBackup({
    repoRoot: REPO_ROOT,
    schemaPath: `${BACKUP_ROOT}/schema.sql`,
    dataPath: `${BACKUP_ROOT}/data.sql`,
    sourceProjectRef: PROJECT_REF,
    expectedProjectRef: PROJECT_REF,
  });
}

function buildEvidence({ policy, baseline, batch, gate, artifacts, restore, migrationAudit, transactional }) {
  const capturedAt = artifacts.map((artifact) => artifact.capturedAt).sort().at(-1);
  const remoteRows = parseMigrationListOutput(gate.report.migrationHistory?.raw ?? '');
  return {
    schemaVersion: 2,
    recoveryMode: RECOVERY_MODES.HIGH_RISK_SCHEMA_ONLY,
    projectRef: PROJECT_REF,
    batchDigest: batch.digest,
    pendingMigrationVersions: batch.versions,
    migrationFiles: batch.files.map(({ version, filename, contentDigest }) => ({ version, filename, contentDigest })),
    immutableThrough: policy.immutableThrough,
    baselineFingerprint: baseline.canonical_drift_hash,
    backup: {
      sourcePath: BACKUP_ROOT,
      sourceProjectRef: PROJECT_REF,
      sourceMatch: validateSourceReview(artifacts),
      sourceVerification: SOURCE_REVIEW,
      capturedAt,
      artifacts: artifacts.map(({ path: artifactPath, sha256: hash, sizeBytes }) => ({ path: artifactPath, sha256: hash, sizeBytes })),
      applicationRestoreInputs: {
        schemaPath: `${BACKUP_ROOT}/schema.sql`,
        dataPath: `${BACKUP_ROOT}/data.sql`,
      },
    },
    migrationHistory: {
      immutableThrough: policy.immutableThrough,
      remoteRows,
      remoteLatest: gate.report.remote?.latest ?? null,
      pendingMigrationVersions: batch.versions,
      migrationHash: batch.files[0].contentDigest,
    },
    affectedRelationsCount: 0,
    destructiveAnalysis: { destructive: false, dataMutating: false, findings: [] },
    applicationRestore: {
      status: restore.status,
      coreSchema: restore.coreSchema,
      businessData: restore.businessData,
      unknownErrors: restore.unknownErrors,
      applicationFailures: restore.applicationFailures,
      checkedRelations: restore.restoredRelations.map((entry) => entry.relation),
      migrationHistoryIncluded: false,
    },
    managedGaps: uniqueManagedGaps(restore.managedGaps),
    isolatedReplay: {
      status: gate.report.localReplay.pass ? 'passed' : 'failed',
      migrationVersion: T4_VERSION,
      pgTapPassed: Number(gate.report.localReplay.pgTapPassed) > 0,
      pgTapTestCount: Number(gate.report.localReplay.pgTapPassed),
      transactional,
    },
    migrationAudit,
    t4Conflicts: gate.report.drift.pendingConflicts.length,
    historicalDrift: gate.report.drift.baselineDifferences.length,
    newMaterialDrift: gate.report.drift.newMaterialCount,
    validationTimestamp: new Date().toISOString(),
    operatorApproval: { status: 'PENDING', by: null, at: null, statement: null },
  };
}

function verifyCandidate({ evidence, batch, policy, baseline }) {
  const result = validateSchemaOnlyEvidence({
    evidence,
    expectedBatch: batch,
    expectedProjectRef: PROJECT_REF,
    expectedImmutableThrough: policy.immutableThrough,
    expectedBaselineFingerprint: baseline.canonical_drift_hash,
    requireOperatorApproval: false,
    readArtifact: (relativePath) => sha256(readFileSync(path.resolve(REPO_ROOT, relativePath))),
  });
  if (!result.ok) fail(result.errors.join('\n'));
}

function writeCandidate(relativeOutput, evidence) {
  const output = path.resolve(REPO_ROOT, relativeOutput);
  const backupRoot = path.resolve(REPO_ROOT, '.backups');
  const relative = path.relative(backupRoot, output);
  if (relative.startsWith('..') || path.isAbsolute(relative)) fail('Evidence output must remain under .backups/.');
  mkdirSync(path.dirname(output), { recursive: true });
  writeFileSync(output, `${JSON.stringify(evidence, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
  return path.relative(REPO_ROOT, output).replaceAll('\\', '/');
}

export async function createT4SchemaOnlyEvidence({ output = DEFAULT_OUTPUT } = {}) {
  const policy = loadPolicy(REPO_ROOT);
  if (policy.productionProjectRef !== PROJECT_REF) fail('Production project policy changed.');
  const baseline = approvedBaseline(policy);
  const gate = await runPrepushGate({ allowHighRisk: true });
  assertGate(gate, policy, baseline);
  const pendingPaths = gate.report.pending.files;
  const batch = exactBatch(pendingPaths);
  const transactional = migrationIsTransactional(pendingPaths[0]);
  if (!transactional) fail('T4 migration is not explicitly transactional.');
  const risk = scanPendingMigrationRisk(pendingPaths);
  recoveryAnalysis(pendingPaths, risk);
  const artifacts = ['schema.sql', 'data.sql', 'roles.sql'].map((name) => relativeArtifact(`${BACKUP_ROOT}/${name}`));
  if (!validateSourceReview(artifacts)) fail('Backup source review does not bind all artifacts to Production.');
  const restore = applicationRestore();
  if (restore.status !== 'passed' || restore.applicationFailures !== 0 || restore.unknownErrors !== 0) {
    fail('Application-owned backup restore did not pass.');
  }
  const migrationAudit = runMigrationAudit();
  if (migrationAudit.status !== 'passed') fail('Migration audit did not pass.');
  const evidence = buildEvidence({ policy, baseline, batch, gate, artifacts, restore, migrationAudit, transactional });
  verifyCandidate({ evidence, batch, policy, baseline });
  return { output: writeCandidate(output, evidence), evidence };
}

async function main() {
  const output = process.argv[2] ?? DEFAULT_OUTPUT;
  const result = await createT4SchemaOnlyEvidence({ output });
  process.stdout.write(`Evidence candidate written: ${result.output}\n`);
  process.stdout.write('Operator approval status: PENDING\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}
