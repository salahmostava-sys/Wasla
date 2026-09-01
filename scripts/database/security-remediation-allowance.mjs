import { canonicalizeDriftDifference, summarizeDriftDifferences } from './drift-baseline.mjs';

export const APPROVED_SECURITY_REMEDIATION = 'APPROVED_EXACT_SECURITY_REMEDIATION';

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

function conflictsBelongToCurrentDrift(conflicts, currentDifferences) {
  const current = new Map();
  for (const difference of currentDifferences) {
    const canonical = canonicalizeDriftDifference(difference);
    const key = differenceKey(canonical);
    const items = current.get(key) ?? [];
    items.push(canonical);
    current.set(key, items);
  }

  return conflicts.every((conflict) => {
    const canonical = canonicalizeDriftDifference(conflict);
    const candidates = current.get(differenceKey(canonical)) ?? [];
    return candidates.some((candidate) =>
      candidate.remote_fingerprint === canonical.remote_fingerprint,
    );
  });
}

function exactAllowanceMatches({
  allowance,
  projectRef,
  immutableThrough,
  pendingBatch,
  currentSummary,
  conflicts,
  currentDifferences,
}) {
  if (allowance?.classification !== APPROVED_SECURITY_REMEDIATION) return false;
  if (allowance.projectRef !== projectRef) return false;
  if (allowance.immutableThrough !== immutableThrough) return false;
  if (allowance.currentDriftCount !== currentSummary.count) return false;
  if (allowance.currentDriftHash !== currentSummary.hash) return false;
  if (allowance.batchDigest !== pendingBatch?.digest) return false;

  const pendingFiles = Array.isArray(pendingBatch?.files) ? pendingBatch.files : [];
  if (!sameBatchFiles(allowance.batchFiles, pendingFiles)) return false;
  if (allowance.expiresAfterMigration !== pendingFiles.at(-1)?.version) return false;
  if (!Array.isArray(allowance.requiredSqlTests) || allowance.requiredSqlTests.length === 0) return false;
  if (!Array.isArray(conflicts) || conflicts.length === 0) return false;
  if (!conflictsBelongToCurrentDrift(conflicts, currentDifferences)) return false;
  return true;
}

/**
 * Approve only one exact, already-reviewed security remediation transition.
 *
 * This is deliberately not a historical drift baseline. It is bound to the
 * observed Production drift fingerprint plus the exact current pending batch.
 * Any change in Production, project identity, immutable boundary, migration
 * bodies/order, or pending set makes the allowance unusable.
 */
export function classifySecurityRemediationAllowance({
  policy,
  projectRef,
  immutableThrough,
  pendingBatch,
  currentDifferences = [],
  conflicts = [],
}) {
  const currentSummary = summarizeDriftDifferences(currentDifferences);
  const allowances = Array.isArray(policy?.securityRemediationAllowances)
    ? policy.securityRemediationAllowances
    : [];
  const candidates = allowances.filter((allowance) =>
    exactAllowanceMatches({
      allowance,
      projectRef,
      immutableThrough,
      pendingBatch,
      currentSummary,
      conflicts,
      currentDifferences,
    }),
  );

  if (candidates.length !== 1) {
    return {
      approved: false,
      classification: null,
      reason: candidates.length > 1
        ? 'Ambiguous duplicate security remediation allowances.'
        : 'No exact security remediation allowance matches the current Production state and pending batch.',
      currentDriftCount: currentSummary.count,
      currentDriftHash: currentSummary.hash,
      requiredSqlTests: [],
      conflictsCovered: false,
    };
  }

  const [allowance] = candidates;
  return {
    approved: true,
    classification: APPROVED_SECURITY_REMEDIATION,
    reason: allowance.reason,
    currentDriftCount: currentSummary.count,
    currentDriftHash: currentSummary.hash,
    batchDigest: allowance.batchDigest,
    expiresAfterMigration: allowance.expiresAfterMigration,
    requiredSqlTests: [...allowance.requiredSqlTests],
    conflictsCovered: true,
  };
}
