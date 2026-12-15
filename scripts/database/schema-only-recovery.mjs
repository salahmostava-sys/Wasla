/**
 * Pure recovery-governance rules for high-risk, schema-only migrations.
 *
 * This module deliberately does not perform I/O.  Backup files, restore
 * replay, and migration analysis are supplied as evidence and verified by
 * the callers that own those operations.
 */

import { pendingConflictApprovalIdentity } from './pending-conflict-allowance.mjs';

export const RECOVERY_MODES = Object.freeze({
  DATA_MUTATING_OR_DESTRUCTIVE: 'data_mutating_or_destructive',
  HIGH_RISK_SCHEMA_ONLY: 'high_risk_schema_only',
});

const MANAGED_SCHEMAS = new Set(['auth', 'storage', 'vault']);
const PLATFORM_EXTENSIONS = new Map([
  ['pg_cron', 'pg_catalog'],
  ['hypopg', 'extensions'],
  ['index_advisor', 'extensions'],
  ['pg_stat_statements', 'extensions'],
  ['pgcrypto', 'extensions'],
  ['supabase_vault', 'vault'],
  ['uuid-ossp', 'extensions'],
]);
const SCHEMA_SECURITY_LABELS = new Set([
  'SECURITY DEFINER FUNCTION',
  'CREATE OR REPLACE FUNCTION', 'TRIGGER CHANGE', 'TRIGGER DROP',
  'GRANT', 'REVOKE', 'DROP POLICY', 'INDEX DELETION',
  'FOREIGN KEY CHANGE', 'UNIQUE CONSTRAINT', 'NOT NULL',
]);

const text = (value) => String(value ?? '').trim();

function hasItems(value) {
  return Array.isArray(value) && value.length > 0;
}

export function determineRecoveryMode({
  riskLevel,
  affectedRelations = [],
  dataLossFindings = [],
  destructiveFindings = [],
  riskFindings = [],
}) {
  const reasons = [];
  if (text(riskLevel).toUpperCase() !== 'HIGH') reasons.push('risk level is not HIGH');
  if (hasItems(affectedRelations)) reasons.push('affected relations are present');
  if (hasItems(dataLossFindings)) reasons.push('data-loss findings are present');
  if (hasItems(destructiveFindings)) reasons.push('destructive findings are present');
  if (!hasItems(riskFindings)) reasons.push('schema/security risk findings are missing');
  const unsupportedRisk = riskFindings.filter((finding) => !SCHEMA_SECURITY_LABELS.has(text(finding?.label).toUpperCase()));
  if (unsupportedRisk.length > 0) reasons.push('risk includes non-schema/security operations');
  const allowed = reasons.length === 0;
  return {
    mode: allowed
      ? RECOVERY_MODES.HIGH_RISK_SCHEMA_ONLY
      : RECOVERY_MODES.DATA_MUTATING_OR_DESTRUCTIVE,
    allowed,
    reasons,
  };
}

function classifyOne(error) {
  const schema = text(error?.schema).toLowerCase();
  if (MANAGED_SCHEMAS.has(schema)) {
    return { ...error, classification: 'SUPABASE_MANAGED_EXPECTED_GAP' };
  }
  if (schema === 'public' || schema === 'private' || schema === 'app_archive') {
    return { ...error, classification: 'APPLICATION_OWNED_FAILURE' };
  }
  return { ...error, classification: 'UNKNOWN_RESTORE_FAILURE' };
}

export function classifyRestoreErrors(errors = []) {
  const classified = errors.map(classifyOne);
  return {
    managedGaps: classified.filter((error) => error.classification === 'SUPABASE_MANAGED_EXPECTED_GAP'),
    applicationFailures: classified.filter((error) => error.classification === 'APPLICATION_OWNED_FAILURE'),
    unknownFailures: classified.filter((error) => error.classification === 'UNKNOWN_RESTORE_FAILURE'),
  };
}

function compareBatch(evidence, expectedBatch, errors) {
  if (evidence.batchDigest !== expectedBatch?.digest) errors.push('batch digest mismatch');
  if (JSON.stringify(evidence.pendingMigrationVersions) !== JSON.stringify(expectedBatch?.versions)) {
    errors.push('pending migration versions mismatch');
  }
  const actualFiles = evidence.migrationFiles ?? [];
  const expectedFiles = expectedBatch?.files ?? [];
  const projection = (file) => ({
    version: file?.version,
    filename: file?.filename,
    contentDigest: file?.contentDigest,
  });
  if (JSON.stringify(actualFiles.map(projection)) !== JSON.stringify(expectedFiles.map(projection))) {
    errors.push('migration file hash mismatch');
  }
}

function validateBackupIdentity(backup, expectedProjectRef, errors) {
  if (!backup || backup.sourceProjectRef !== expectedProjectRef || backup.sourceMatch !== true) {
    errors.push('backup source project mismatch');
  }
  if (!text(backup?.capturedAt)) errors.push('backup timestamp is missing');
  if (!Array.isArray(backup?.artifacts) || backup.artifacts.length === 0) errors.push('backup artifacts are missing');
  const inputs = backup?.applicationRestoreInputs;
  if (!text(inputs?.schemaPath) || !text(inputs?.dataPath)) errors.push('application restore inputs are missing');
  const artifactPaths = new Set((backup?.artifacts ?? []).map((artifact) => artifact?.path));
  if (inputs && (!artifactPaths.has(inputs.schemaPath) || !artifactPaths.has(inputs.dataPath))) {
    errors.push('application restore inputs are not bound to backup artifacts');
  }
  for (const artifact of backup?.artifacts ?? []) {
    if (!text(artifact.path) || !/^[a-f0-9]{64}$/iu.test(text(artifact.sha256))) {
      errors.push('backup artifact identity is invalid');
      break;
    }
  }
}

function verifyBackupHashes({ backup, readArtifact, errors }) {
  if (typeof readArtifact !== 'function') return;
  for (const artifact of backup?.artifacts ?? []) {
    try {
      const actual = readArtifact(artifact.path);
      if (actual !== text(artifact.sha256).toLowerCase()) errors.push(`backup artifact hash mismatch: ${artifact.path}`);
    } catch {
      errors.push(`backup artifact cannot be verified: ${artifact.path}`);
    }
  }
}

function validateRestore(evidence, errors) {
  const restore = evidence.applicationRestore;
  if (restore?.status !== 'passed' || restore.coreSchema !== true || restore.businessData !== true) {
    errors.push('application-owned restore did not pass');
  }
  if (Number(restore?.applicationFailures ?? 0) > 0) errors.push('application-owned restore failure present');
  if (Number(restore?.unknownErrors ?? 0) > 0) errors.push('unknown restore failure present');
  const gaps = evidence.managedGaps ?? [];
  if (!Array.isArray(gaps) || gaps.some((gap) => !allowedManagedGap(gap))) {
    errors.push('restore contains an unapproved managed gap classification');
  }
}

function allowedManagedGap(gap) {
  if (gap?.classification !== 'SUPABASE_MANAGED_EXPECTED_GAP') return false;
  const schema = text(gap.schema).toLowerCase();
  if (MANAGED_SCHEMAS.has(schema)) return true;
  return ['PLATFORM_EXTENSION_PREPROVISIONED', 'PLATFORM_EXTENSION_UNAVAILABLE_EXPECTED'].includes(gap.kind)
    && PLATFORM_EXTENSIONS.get(text(gap.relation).toLowerCase()) === schema;
}

export function validateSchemaOnlyEvidence({
  evidence,
  expectedBatch,
  expectedProjectRef,
  expectedImmutableThrough,
  expectedBaselineFingerprint,
  expectedApprovedPendingConflicts = [],
  requireOperatorApproval = true,
  readArtifact,
}) {
  const errors = [];
  if (evidence?.schemaVersion !== 2) errors.push('schema-only evidence schema version is invalid');
  if (evidence?.recoveryMode !== RECOVERY_MODES.HIGH_RISK_SCHEMA_ONLY) errors.push('recovery mode is invalid');
  if (evidence?.projectRef !== expectedProjectRef) errors.push('project ref mismatch');
  compareBatch(evidence ?? {}, expectedBatch, errors);
  if (evidence?.immutableThrough !== expectedImmutableThrough) errors.push('immutable boundary mismatch');
  if (evidence?.baselineFingerprint !== expectedBaselineFingerprint) errors.push('baseline fingerprint mismatch');
  validateBackupIdentity(evidence?.backup, expectedProjectRef, errors);
  verifyBackupHashes({ backup: evidence?.backup, readArtifact, errors });
  if (evidence?.affectedRelationsCount !== 0) errors.push('affected relations must be zero');
  const analysis = evidence?.destructiveAnalysis;
  if (analysis?.destructive !== false || analysis?.dataMutating !== false || hasItems(analysis?.findings)) {
    errors.push('destructive or data-mutating analysis is not clean');
  }
  validateRestore(evidence ?? {}, errors);
  if (evidence?.isolatedReplay?.status !== 'passed') errors.push('isolated migration replay did not pass');
  if (evidence?.migrationAudit?.status !== 'passed') errors.push('migration audit did not pass');
  const observedApprovals = evidence?.approvedPendingConflicts ?? [];
  const expectedApprovals = expectedApprovedPendingConflicts.map(pendingConflictApprovalIdentity).sort((a, b) => Number(a > b) - Number(a < b));
  const actualApprovals = Array.isArray(observedApprovals)
    ? observedApprovals.map(pendingConflictApprovalIdentity).sort((a, b) => Number(a > b) - Number(a < b))
    : null;
  if (JSON.stringify(actualApprovals) !== JSON.stringify(expectedApprovals)
      || new Set(expectedApprovals).size !== expectedApprovals.length) {
    errors.push('pending conflict approvals do not match the fresh gate');
  }
  const conflictCount = expectedApprovedPendingConflicts.length;
  if (evidence?.t4Conflicts !== conflictCount
      || (evidence?.pendingConflicts ?? (conflictCount === 0 ? 0 : null)) !== conflictCount
      || (evidence?.unapprovedPendingConflicts ?? (conflictCount === 0 ? 0 : null)) !== 0) {
    errors.push('pending migration conflicts are unapproved or their counts differ');
  }
  if (expectedApprovedPendingConflicts.some((approval) =>
    approval.classification !== 'APPROVED_PENDING_MIGRATION_CONFLICT'
    || approval.projectRef !== expectedProjectRef || approval.immutableThrough !== expectedImmutableThrough
    || approval.batchDigest !== expectedBatch?.digest
    || approval.local_fingerprint !== approval.futureAfterFingerprint
    || approval.remote_fingerprint !== approval.actualBeforeFingerprint
    || !expectedBatch?.files?.some((file) => file.filename === approval.targetMigration && file.contentDigest === approval.targetMigrationContentDigest))) {
    errors.push('fresh pending conflict approval is not bound to the deployment');
  }
  if (requireOperatorApproval) {
    const approval = evidence?.operatorApproval;
    if (approval?.status !== 'APPROVED' || !text(approval.by) || !text(approval.statement)
        || Number.isNaN(Date.parse(approval.at))) {
      errors.push('operator approval is required');
    }
  }
  return { ok: errors.length === 0, errors };
}
