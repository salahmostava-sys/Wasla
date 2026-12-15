#!/usr/bin/env node

// Build a current, schema/security-only recovery candidate for the governed
// Production batch.  The command consumes a locally captured backup manifest;
// it never performs a Production write and never self-approves the evidence.

import { systemTool } from '../system-tool.mjs';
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
  resolveBackupFile,
  scanPendingFilesForDataLoss,
} from './deploy-guard.mjs';
import { runPrepushGate } from './prepush-gate.mjs';
import { parseMigrationListOutput } from './prepush-gate-lib.mjs';
import { reviewedPendingConflicts } from './pending-conflict-allowance.mjs';
import { validateApplicationBackup } from './application-backup-restore.mjs';
import {
  RECOVERY_MODES,
  determineRecoveryMode,
  validateSchemaOnlyEvidence,
} from './schema-only-recovery.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const BACKUP_ROOT = '.backups';
const SHA256 = /^[a-f0-9]{64}$/iu;

const sha256 = (content) => createHash('sha256').update(content).digest('hex');

function fail(message) {
  throw new Error(message);
}

function relativeBackupPath(repoRoot, relativePath) {
  const errors = [];
  const resolved = resolveBackupFile(repoRoot, relativePath, errors);
  if (!resolved) fail(errors.join('\n'));
  return resolved;
}

function normalizedRelativePath(relativePath) {
  return String(relativePath).replaceAll('\\', '/');
}

function requiredText(value, label) {
  if (typeof value !== 'string' || value.trim() === '') fail(`${label} is required.`);
  return value.trim();
}

function readManifest(repoRoot, manifestPath) {
  const resolved = relativeBackupPath(repoRoot, manifestPath);
  try {
    return JSON.parse(readFileSync(resolved, 'utf8'));
  } catch (error) {
    fail(`Backup manifest is not valid JSON: ${error.message}`);
  }
}

/**
 * Re-read every backup artifact and bind its current checksum to the candidate.
 * The manifest supplies provenance; hashes are always calculated here.
 */
export function collectBackupArtifacts({ repoRoot, manifest }) {
  if (!manifest || typeof manifest !== 'object') fail('Backup manifest must be a JSON object.');
  const sourceProjectRef = requiredText(manifest.sourceProjectRef, 'Backup source project ref');
  const sourceVerification = requiredText(manifest.sourceVerification, 'Backup source verification');
  const capturedAt = requiredText(manifest.capturedAt, 'Backup capture timestamp');
  if (Number.isNaN(Date.parse(capturedAt))) fail('Backup capture timestamp is invalid.');
  if (!Array.isArray(manifest.artifacts) || manifest.artifacts.length === 0) {
    fail('Backup manifest must contain artifacts.');
  }

  const seen = new Set();
  const artifacts = manifest.artifacts.map((entry) => {
    const artifactPath = normalizedRelativePath(requiredText(entry?.path, 'Backup artifact path'));
    if (seen.has(artifactPath)) fail(`Backup manifest contains duplicate artifact: ${artifactPath}`);
    seen.add(artifactPath);
    const resolved = relativeBackupPath(repoRoot, artifactPath);
    const content = readFileSync(resolved);
    return {
      path: artifactPath,
      sha256: sha256(content),
      sizeBytes: content.length,
      capturedAt: statSync(resolved).mtime.toISOString(),
    };
  });

  const manifestInputs = manifest.applicationRestoreInputs ?? {};
  const schemaPath = normalizedRelativePath(
    manifestInputs.schemaPath ?? artifacts.find((artifact) => path.basename(artifact.path).toLowerCase() === 'schema.sql')?.path ?? '',
  );
  const dataPath = normalizedRelativePath(
    manifestInputs.dataPath ?? artifacts.find((artifact) => path.basename(artifact.path).toLowerCase() === 'data.sql')?.path ?? '',
  );
  if (!schemaPath || !dataPath || !seen.has(schemaPath) || !seen.has(dataPath)) {
    fail('Backup manifest must bind schema.sql and data.sql as application restore inputs.');
  }

  return {
    sourceProjectRef,
    sourceVerification,
    capturedAt,
    sourcePath: manifest.sourcePath ? normalizedRelativePath(manifest.sourcePath) : path.dirname(schemaPath),
    artifacts,
    applicationRestoreInputs: { schemaPath, dataPath },
  };
}

/** Fail closed before any evidence is built from an incomplete gate report. */
export function validateCurrentGate(gate) {
  const report = gate?.report;
  if (!report || typeof report !== 'object') fail('Pre-push gate report is missing.');
  if (gate.exitCode !== 0) fail('Pre-push gate did not pass with high-risk review enabled.');
  if (report.linked?.verified !== true) fail('Linked Production project is not verified.');
  if (!Array.isArray(report.pending?.filenames) || report.pending.filenames.length === 0) {
    fail('No current pending migration was found.');
  }
  if (!Array.isArray(report.pending.files) || report.pending.files.length !== report.pending.filenames.length) {
    fail('Pending migration file paths are incomplete.');
  }
  if (report.migrationImmutability?.pass !== true) fail('Migration immutability did not pass.');
  if (report.migrationHistory?.pass !== true) fail('Migration history did not pass.');
  if (report.dryRun?.pass !== true) fail('Supabase dry-run did not pass.');
  if (report.localReplay?.pass !== true) fail('Isolated migration replay did not pass.');
  if (report.risk?.level !== 'HIGH') fail('Current batch is not classified HIGH risk.');
  if (report.drift?.baseline?.status !== 'MATCH') fail('Current drift baseline does not match.');
  if (Number(report.drift?.newMaterialCount ?? 0) !== 0) fail('Current gate has new material drift.');
  if ((report.drift?.unknown ?? []).length !== 0) fail('Current gate has unknown drift.');
  reviewedPendingConflicts(report.drift);
  return report;
}

function migrationAudit(repoRoot) {
  const result = spawnSync(process.execPath, ['scripts/check-migration-history.mjs'], {
    cwd: repoRoot,
    encoding: 'utf8',
    stdio: 'pipe',
  });
  return { status: result.status === 0 && !result.error ? 'passed' : 'failed' };
}

function readApprovedBaseline(repoRoot, policy, projectRef) {
  const baselinePath = path.resolve(repoRoot, policy.approvedHistoricalDriftBaseline);
  if (!existsSync(baselinePath)) fail('Approved drift baseline file is missing.');
  const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'));
  if (baseline.status !== 'approved' || baseline.project_ref !== projectRef) {
    fail('Approved drift baseline is not bound to the linked Production project.');
  }
  if (!SHA256.test(String(baseline.canonical_drift_hash ?? ''))) {
    fail('Approved drift baseline fingerprint is invalid.');
  }
  return baseline;
}

function transactionState(filePath) {
  const sql = maskSqlNonExecutableText(readFileSync(filePath, 'utf8'));
  const statements = splitSqlStatements(sql)
    .map((statement) => statement.replace(/\s+/gu, ' ').trim().replace(/;$/u, '').toUpperCase())
    .filter(Boolean);
  return statements[0] === 'BEGIN' && statements.at(-1) === 'COMMIT';
}

function buildBackupEvidence({ backup, projectRef }) {
  if (backup.sourceProjectRef !== projectRef) fail('Backup source project does not match linked Production.');
  return {
    sourcePath: backup.sourcePath,
    sourceProjectRef: backup.sourceProjectRef,
    sourceMatch: true,
    sourceVerification: backup.sourceVerification,
    capturedAt: backup.capturedAt,
    artifacts: backup.artifacts.map(({ path: artifactPath, sha256: digest, sizeBytes }) => ({
      path: artifactPath,
      sha256: digest,
      sizeBytes,
    })),
    applicationRestoreInputs: backup.applicationRestoreInputs,
  };
}

export function buildSchemaOnlyEvidence({
  policy,
  baselineFingerprint,
  gate,
  batch,
  backup,
  headSha,
  migrationAudit: audit,
  restore,
  transactional = null,
}) {
  const report = gate.report;
  const projectRef = report.linked.ref ?? policy.productionProjectRef;
  const pendingConflicts = report.drift.pendingConflicts ?? [];
  const approvedPendingConflicts = reviewedPendingConflicts(report.drift);
  const remoteRows = parseMigrationListOutput(report.migrationHistory?.raw ?? '');
  return {
    schemaVersion: 2,
    recoveryMode: RECOVERY_MODES.HIGH_RISK_SCHEMA_ONLY,
    projectRef,
    currentHead: headSha,
    batchDigest: batch.digest,
    pendingMigrationVersions: batch.versions,
    migrationFiles: batch.files.map(({ version, filename, contentDigest }) => ({ version, filename, contentDigest })),
    immutableThrough: policy.immutableThrough,
    baselineFingerprint,
    backup: buildBackupEvidence({ backup, projectRef }),
    migrationHistory: {
      immutableThrough: policy.immutableThrough,
      remoteRows,
      remoteLatest: report.remote?.latest ?? null,
      pendingMigrationVersions: batch.versions,
      migrationHash: batch.files[0]?.contentDigest ?? null,
    },
    affectedRelationsCount: 0,
    destructiveAnalysis: { destructive: false, dataMutating: false, findings: [] },
    applicationRestore: {
      status: restore?.status ?? 'pending',
      coreSchema: restore?.coreSchema ?? false,
      businessData: restore?.businessData ?? false,
      unknownErrors: restore?.unknownErrors ?? null,
      applicationFailures: restore?.applicationFailures ?? null,
      checkedRelations: restore?.restoredRelations?.map((entry) => entry.relation) ?? [],
      migrationHistoryIncluded: false,
    },
    managedGaps: (restore?.managedGaps ?? []).map(({ classification, phase, schema, relation, kind }) => ({ classification, phase, schema, relation, kind })),
    isolatedReplay: {
      status: report.localReplay.pass ? 'passed' : 'failed',
      migrationVersions: report.localReplay.extraMigrationVersions ?? batch.versions,
      pgTapPassed: Number(report.localReplay.pgTapPassed ?? 0) > 0,
      pgTapTestCount: Number(report.localReplay.pgTapPassed ?? 0),
      transactional,
    },
    migrationAudit: audit,
    pendingConflicts: pendingConflicts.length,
    t4Conflicts: pendingConflicts.length,
    unapprovedPendingConflicts: 0,
    approvedPendingConflicts,
    historicalDrift: (report.drift.baselineDifferences ?? []).length,
    newMaterialDrift: Number(report.drift.newMaterialCount ?? 0),
    validationTimestamp: new Date().toISOString(),
    operatorApproval: { status: 'PENDING', by: null, at: null, statement: null },
  };
}

function validateCandidate({ repoRoot, evidence, batch, policy, baselineFingerprint, approvedPendingConflicts }) {
  const errors = [];
  const result = validateSchemaOnlyEvidence({
    evidence,
    expectedBatch: batch,
    expectedProjectRef: policy.productionProjectRef,
    expectedImmutableThrough: policy.immutableThrough,
    expectedBaselineFingerprint: baselineFingerprint,
    expectedApprovedPendingConflicts: approvedPendingConflicts,
    requireOperatorApproval: false,
    readArtifact: (relativePath) => {
      const resolved = relativeBackupPath(repoRoot, relativePath);
      return sha256(readFileSync(resolved));
    },
  });
  errors.push(...result.errors);
  if (errors.length > 0) fail(errors.join('\n'));
  return result;
}

function writeCandidate(repoRoot, outputPath, evidence) {
  const relative = normalizedRelativePath(outputPath);
  const output = path.resolve(repoRoot, relative);
  const backupRoot = path.resolve(repoRoot, BACKUP_ROOT);
  const withinRoot = path.relative(backupRoot, output);
  if (!relative.startsWith(`${BACKUP_ROOT}/`) || withinRoot.startsWith('..') || path.isAbsolute(withinRoot)) {
    fail('Evidence output must remain under .backups/.');
  }
  mkdirSync(path.dirname(output), { recursive: true });
  writeFileSync(output, `${JSON.stringify(evidence, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
  return relative;
}

export async function createSchemaOnlyEvidence({
  repoRoot = REPO_ROOT,
  manifestPath,
  outputPath = `.backups/schema-only/${new Date().toISOString().replace(/[-:TZ.]/gu, '').slice(0, 14)}-evidence-candidate.json`,
} = {}) {
  const manifest = readManifest(repoRoot, requiredText(manifestPath, 'Backup manifest path'));
  const policy = loadPolicy(repoRoot);
  const gate = await runPrepushGate({ allowHighRisk: true });
  const report = validateCurrentGate(gate);
  if (report.linked.ref !== policy.productionProjectRef) fail('Linked project ref does not match policy.');
  const baseline = readApprovedBaseline(repoRoot, policy, report.linked.ref);
  const batch = calculateMigrationBatch({ repoRoot, pendingFilePaths: report.pending.files });
  const dataLossFindings = scanPendingFilesForDataLoss(report.pending.files);
  const affectedRelations = [...new Set(dataLossFindings.flatMap((finding) => finding.affectedRelations))];
  const recovery = determineRecoveryMode({
    riskLevel: report.risk.level,
    affectedRelations,
    dataLossFindings,
    destructiveFindings: dataLossFindings.flatMap((finding) => finding.findings),
    riskFindings: report.risk.findings,
  });
  if (!recovery.allowed || recovery.mode !== RECOVERY_MODES.HIGH_RISK_SCHEMA_ONLY) {
    fail(`Current batch is not eligible for schema-only recovery: ${recovery.reasons.join(', ')}`);
  }
  const backup = collectBackupArtifacts({ repoRoot, manifest });
  const restore = validateApplicationBackup({
    repoRoot,
    schemaPath: backup.applicationRestoreInputs.schemaPath,
    dataPath: backup.applicationRestoreInputs.dataPath,
    sourceProjectRef: backup.sourceProjectRef,
    expectedProjectRef: report.linked.ref,
  });
  if (restore.status !== 'passed' || restore.coreSchema !== true || restore.businessData !== true
      || restore.applicationFailures !== 0 || restore.unknownErrors !== 0) {
    fail('Application-owned backup restore did not pass.');
  }
  const audit = migrationAudit(repoRoot);
  if (audit.status !== 'passed') fail('Migration audit did not pass.');
  const headSha = spawnSync(systemTool('git'), ['rev-parse', 'HEAD'], { cwd: repoRoot, encoding: 'utf8' }).stdout.trim();
  if (!/^[a-f0-9]{40}$/iu.test(headSha)) fail('Could not resolve current repository HEAD.');
  const evidence = buildSchemaOnlyEvidence({
    policy,
    baselineFingerprint: baseline.canonical_drift_hash,
    gate,
    batch,
    backup,
    headSha: headSha.toLowerCase(),
    migrationAudit: audit,
    restore,
    transactional: batch.files.every((file) => transactionState(path.resolve(repoRoot, file.path))),
  });
  validateCandidate({ repoRoot, evidence, batch, policy, baselineFingerprint: baseline.canonical_drift_hash, approvedPendingConflicts: report.drift.approvedPendingConflicts ?? [] });
  return { output: writeCandidate(repoRoot, outputPath, evidence), evidence };
}

async function main() {
  const [manifestPath, outputPath] = process.argv.slice(2);
  if (!manifestPath) fail('Usage: node scripts/database/create-schema-only-evidence.mjs <.backups/manifest.json> [<.backups/output.json>]');
  const result = await createSchemaOnlyEvidence({ manifestPath, outputPath });
  process.stdout.write(`Evidence candidate written: ${result.output}\n`);
  process.stdout.write('Operator approval status: PENDING\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}
