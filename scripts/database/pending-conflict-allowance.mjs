import { canonicalizeDriftDifference } from './drift-baseline.mjs';

const APPROVED_CLASSIFICATION = 'APPROVED_PENDING_MIGRATION_CONFLICT';

export function pendingConflictApprovalIdentity(approval) {
  return JSON.stringify([
    approval.classification, approval.section, approval.id, approval.kind, approval.field,
    approval.local_fingerprint, approval.remote_fingerprint, approval.projectRef,
    approval.immutableThrough, approval.historicalBoundaryFingerprint,
    approval.actualBeforeFingerprint, approval.futureAfterFingerprint,
    approval.targetMigration, approval.targetMigrationContentDigest, approval.batchDigest,
  ]);
}

// This verifies the gate's partition, never grants an approval. The gate itself
// must have matched policy, observed catalog and the exact migration batch.
export function reviewedPendingConflicts(drift) {
  const conflicts = drift.pendingConflicts ?? [];
  const approved = drift.approvedPendingConflicts ?? [];
  const unapproved = drift.unapprovedPendingConflicts ?? [];
  const canonicalKey = (entry) => JSON.stringify([
    entry.section, entry.id, entry.kind, entry.field, entry.local_fingerprint, entry.remote_fingerprint,
  ]);
  const observed = conflicts.map((entry) => canonicalKey(canonicalizeDriftDifference(entry)));
  const accepted = approved.map(canonicalKey);
  if (unapproved.length !== 0 || accepted.length !== observed.length
      || new Set(accepted).size !== accepted.length || new Set(observed).size !== observed.length
      || approved.some((entry) => entry.classification !== APPROVED_CLASSIFICATION)
      || observed.some((key) => !accepted.includes(key))) {
    throw new Error('Unreviewed or inconsistent pending migration conflicts.');
  }
  return approved;
}

function differenceKey(difference) {
  return [
    difference.section,
    difference.id,
    difference.kind ?? '',
    difference.field ?? '',
  ].join('\u0000');
}

function sameBatchFiles(allowanceFiles, pendingFiles) {
  if (!Array.isArray(allowanceFiles) || allowanceFiles.length !== pendingFiles.length) {
    return false;
  }

  return allowanceFiles.every((allowanceFile, index) => {
    const pendingFile = pendingFiles[index];
    return allowanceFile?.version === pendingFile?.version &&
      allowanceFile?.filename === pendingFile?.filename &&
      allowanceFile?.contentDigest === pendingFile?.contentDigest;
  });
}

function exactHistoricalDifference({ conflict, historicalDifferences, allowance }) {
  const conflictKey = differenceKey(conflict);
  const matches = historicalDifferences
    .filter((difference) => differenceKey(difference) === conflictKey)
    .map((difference) => canonicalizeDriftDifference(difference));

  if (matches.length !== 1) return null;
  const historical = matches[0];
  return historical.local_fingerprint === allowance.historicalBoundaryFingerprint &&
    historical.remote_fingerprint === allowance.actualBeforeFingerprint
    ? historical
    : null;
}

function matchesExactAllowance({ allowance, conflict, historicalDifferences, pendingBatch, projectRef, immutableThrough }) {
  if (allowance?.classification !== APPROVED_CLASSIFICATION) return false;
  if (allowance.projectRef !== projectRef || allowance.immutableThrough !== immutableThrough) return false;

  const canonicalConflict = canonicalizeDriftDifference(conflict);
  if (allowance.section !== canonicalConflict.section ||
      allowance.id !== canonicalConflict.id ||
      allowance.kind !== canonicalConflict.kind ||
      allowance.field !== canonicalConflict.field) {
    return false;
  }
  if (allowance.actualBeforeFingerprint !== canonicalConflict.remote_fingerprint ||
      allowance.futureAfterFingerprint !== canonicalConflict.local_fingerprint) {
    return false;
  }

  const pendingFiles = Array.isArray(pendingBatch?.files) ? pendingBatch.files : [];
  if (!sameBatchFiles(allowance.batchFiles, pendingFiles)) return false;
  if (allowance.batchDigest !== pendingBatch?.digest) return false;

  const targetFile = pendingFiles.find((file) => file.filename === allowance.targetMigration);
  if (!targetFile || targetFile.contentDigest !== allowance.targetMigrationContentDigest) {
    return false;
  }

  return exactHistoricalDifference({ conflict, historicalDifferences, allowance }) !== null;
}

/**
 * Classify only the explicitly approved pending conflict transition.
 *
 * Every comparison is exact. The caller must provide the batch recomputed from
 * the current migration files and the pre-pending catalog differences. A
 * policy entry therefore becomes unusable when the target migration is gone,
 * the batch changes, the immutable boundary changes, the observed routine
 * state changes, or the transition has already produced no pending conflict.
 */
export function classifyPendingConflictAllowances({
  policy,
  projectRef,
  immutableThrough,
  pendingBatch,
  conflicts = [],
  historicalDifferences = [],
}) {
  const allowances = Array.isArray(policy?.pendingConflictAllowances)
    ? policy.pendingConflictAllowances
    : [];
  const approved = [];
  const unapproved = [];
  const consumedAllowances = new Set();

  for (const conflict of conflicts) {
    const canonicalConflict = canonicalizeDriftDifference(conflict);
    const candidates = allowances
      .map((allowance, index) => ({ allowance, index }))
      .filter(({ allowance, index }) =>
        !consumedAllowances.has(index) &&
        matchesExactAllowance({
          allowance,
          conflict,
          historicalDifferences,
          pendingBatch,
          projectRef,
          immutableThrough,
        }),
      );

    // Ambiguous duplicate approvals fail closed. An allowance is also
    // single-use so a duplicated conflict cannot be hidden by one entry.
    if (candidates.length !== 1) {
      unapproved.push(conflict);
      continue;
    }

    const [{ allowance, index }] = candidates;
    consumedAllowances.add(index);
    approved.push({
      ...canonicalConflict,
      classification: APPROVED_CLASSIFICATION,
      reason: allowance.reason,
      projectRef: allowance.projectRef,
      immutableThrough: allowance.immutableThrough,
      historicalBoundaryFingerprint: allowance.historicalBoundaryFingerprint,
      actualBeforeFingerprint: allowance.actualBeforeFingerprint,
      futureAfterFingerprint: allowance.futureAfterFingerprint,
      targetMigration: allowance.targetMigration,
      targetMigrationContentDigest: allowance.targetMigrationContentDigest,
      batchDigest: allowance.batchDigest,
    });
  }

  return { approved, unapproved };
}
