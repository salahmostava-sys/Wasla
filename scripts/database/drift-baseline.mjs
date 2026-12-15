import { createHash } from 'node:crypto';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';

export const DRIFT_BASELINE_SCHEMA_VERSION = 1;
export const APPROVED_DRIFT_BASELINE_STATUS = 'approved';
export const CANDIDATE_DRIFT_BASELINE_STATUS = 'candidate';

const SHA256 = /^[0-9a-f]{64}$/iu;

function canonicalize(value) {
  if (value === undefined) return { __undefined__: true };
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value).sort((a, b) => Number(a > b) - Number(a < b)).map((key) => [key, canonicalize(value[key])]),
    );
  }
  return value;
}

function stableJson(value) {
  return JSON.stringify(canonicalize(value));
}

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

function valueFingerprint(value) {
  return sha256(stableJson(value));
}

export function canonicalizeDriftDifference(difference) {
  return {
    section: String(difference.section ?? ''),
    id: String(difference.id ?? ''),
    kind: String(difference.kind ?? ''),
    field: difference.field == null ? null : String(difference.field),
    local_fingerprint: valueFingerprint(difference.local ?? null),
    remote_fingerprint: valueFingerprint(difference.remote ?? null),
  };
}

function sortEntries(entries) {
  return [...entries].sort((left, right) => stableJson(left).localeCompare(stableJson(right)));
}

function entriesFingerprint(entries) {
  return sha256(stableJson(sortEntries(entries)));
}

export function summarizeDriftDifferences(differences = []) {
  const entries = sortEntries(differences.map(canonicalizeDriftDifference));
  return { count: entries.length, hash: entriesFingerprint(entries), entries };
}

export function buildDriftBaseline({
  projectRef,
  baselineThroughMigration,
  differences,
  generatedAt,
  approvedAt = null,
  approvedBy = null,
  approvalReason = null,
  status = 'candidate',
}) {
  const summary = summarizeDriftDifferences(differences);
  return {
    schema_version: DRIFT_BASELINE_SCHEMA_VERSION,
    status,
    project_ref: projectRef,
    baseline_through_migration: baselineThroughMigration,
    drift_count: summary.count,
    canonical_drift_hash: summary.hash,
    drift_entries: summary.entries,
    generated_at: generatedAt ?? new Date().toISOString(),
    approved_at: approvedAt,
    approved_by: approvedBy,
    approval_reason: approvalReason,
  };
}

function requiredString(value, field, errors) {
  if (typeof value !== 'string' || value.trim() === '') errors.push(`${field} is required.`);
}

function validateMetadata(baseline, projectRef, boundary, errors, { requireApproval = true } = {}) {
  if (baseline.schema_version !== DRIFT_BASELINE_SCHEMA_VERSION) errors.push('Unsupported drift baseline schema version.');
  const expectedStatus = requireApproval ? APPROVED_DRIFT_BASELINE_STATUS : CANDIDATE_DRIFT_BASELINE_STATUS;
  if (baseline.status !== expectedStatus) {
    errors.push(requireApproval ? 'Drift baseline is not approved.' : 'Drift baseline is not a candidate.');
  }
  if (baseline.project_ref !== projectRef) errors.push('Drift baseline project ref does not match the linked Production project.');
  if (baseline.baseline_through_migration !== boundary) errors.push('Drift baseline migration boundary does not match immutableThrough.');
  requiredString(baseline.generated_at, 'generated_at', errors);
  if (requireApproval) {
    requiredString(baseline.approved_at, 'approved_at', errors);
    requiredString(baseline.approved_by, 'approved_by', errors);
    requiredString(baseline.approval_reason, 'approval_reason', errors);
  } else if (baseline.approved_at != null || baseline.approved_by != null || baseline.approval_reason != null) {
    errors.push('Candidate drift baseline must not contain approval metadata.');
  }
}

function validateShape(baseline, errors) {
  const allowedKeys = new Set([
    'schema_version',
    'status',
    'project_ref',
    'baseline_through_migration',
    'drift_count',
    'canonical_drift_hash',
    'drift_entries',
    'generated_at',
    'approved_at',
    'approved_by',
    'approval_reason',
  ]);
  for (const key of Object.keys(baseline ?? {})) {
    if (!allowedKeys.has(key)) errors.push(`Unexpected drift baseline field: ${key}.`);
  }
  if (!Number.isInteger(baseline.drift_count) || baseline.drift_count < 0) errors.push('drift_count must be a non-negative integer.');
  if (!SHA256.test(String(baseline.canonical_drift_hash ?? ''))) errors.push('canonical_drift_hash must be SHA-256.');
  if (!Array.isArray(baseline.drift_entries)) errors.push('drift_entries must be an array.');
  const allowedEntryKeys = new Set([
    'section',
    'id',
    'kind',
    'field',
    'local_fingerprint',
    'remote_fingerprint',
  ]);
  for (const [index, entry] of (baseline.drift_entries ?? []).entries()) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      errors.push(`Drift baseline entry ${index} must be an object.`);
      continue;
    }
    for (const key of Object.keys(entry)) {
      if (!allowedEntryKeys.has(key)) errors.push(`Unexpected drift baseline entry field: ${key}.`);
    }
    for (const key of ['section', 'id', 'kind']) {
      if (typeof entry[key] !== 'string' || entry[key].trim() === '') {
        errors.push(`Drift baseline entry ${index}.${key} is required.`);
      }
    }
    if (entry.field != null && typeof entry.field !== 'string') {
      errors.push(`Drift baseline entry ${index}.field must be a string or null.`);
    }
    for (const key of ['local_fingerprint', 'remote_fingerprint']) {
      if (!SHA256.test(String(entry[key] ?? ''))) errors.push(`Drift baseline entry ${index}.${key} must be SHA-256.`);
    }
  }
}

function compareEntries(expected, actual, errors) {
  if (actual.drift_count !== expected.count) errors.push('Drift baseline count does not match current material drift.');
  if (actual.canonical_drift_hash !== expected.hash) errors.push('Drift baseline hash does not match current material drift.');
  const actualEntries = sortEntries(actual.drift_entries ?? []);
  if (stableJson(actualEntries) !== stableJson(expected.entries)) errors.push('Drift baseline entries do not match current material drift.');
  if (actual.canonical_drift_hash !== entriesFingerprint(actual.drift_entries ?? [])) errors.push('Drift baseline fingerprint does not match its entries.');
  const expectedKeys = new Set(expected.entries.map(stableJson));
  const actualKeys = new Set(actualEntries.map(stableJson));
  return {
    newDriftCount: [...expectedKeys].filter((entry) => !actualKeys.has(entry)).length,
    missingBaselineCount: [...actualKeys].filter((entry) => !expectedKeys.has(entry)).length,
  };
}

function verifyDriftBaselineWithApproval({
  baseline,
  projectRef,
  baselineThroughMigration,
  differences,
  requireApproval,
}) {
  const errors = [];
  if (!baseline || typeof baseline !== 'object') {
    return {
      ok: false,
      errors: [requireApproval ? 'Approved historical drift baseline is missing.' : 'Candidate drift baseline is missing.'],
    };
  }
  validateMetadata(baseline, projectRef, baselineThroughMigration, errors, { requireApproval });
  validateShape(baseline, errors);
  const expected = summarizeDriftDifferences(differences);
  const comparison = Array.isArray(baseline.drift_entries)
    ? compareEntries(expected, baseline, errors)
    : { newDriftCount: expected.count, missingBaselineCount: 0 };
  return { ok: errors.length === 0, errors, driftCount: expected.count, driftHash: expected.hash, ...comparison };
}

export function verifyDriftBaseline({ baseline, projectRef, baselineThroughMigration, differences }) {
  return verifyDriftBaselineWithApproval({
    baseline,
    projectRef,
    baselineThroughMigration,
    differences,
    requireApproval: true,
  });
}

export function verifyDriftBaselineCandidate({ baseline, projectRef, baselineThroughMigration, differences }) {
  return verifyDriftBaselineWithApproval({
    baseline,
    projectRef,
    baselineThroughMigration,
    differences,
    requireApproval: false,
  });
}

export function approveDriftBaseline({ candidate, approvedAt, approvedBy, approvalReason }) {
  const errors = [];
  validateMetadata(candidate, candidate?.project_ref, candidate?.baseline_through_migration, errors, {
    requireApproval: false,
  });
  validateShape(candidate, errors);
  requiredString(approvedAt, 'approved_at', errors);
  requiredString(approvedBy, 'approved_by', errors);
  requiredString(approvalReason, 'approval_reason', errors);
  if (errors.length > 0) throw new Error(`Cannot approve drift baseline: ${errors.join(' ')}`);
  return {
    ...candidate,
    status: APPROVED_DRIFT_BASELINE_STATUS,
    approved_at: approvedAt,
    approved_by: approvedBy,
    approval_reason: approvalReason,
  };
}

function resolveBaselinePath(repoRoot, relativePath) {
  if (typeof relativePath !== 'string' || path.isAbsolute(relativePath)) throw new Error('Drift baseline path must be relative.');
  const root = path.resolve(repoRoot);
  const target = path.resolve(root, relativePath);
  const relative = path.relative(root, target);
  if (relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('Drift baseline path escapes the repository.');
  return target;
}

export function loadDriftBaseline({ repoRoot, relativePath }) {
  try {
    const target = resolveBaselinePath(repoRoot, relativePath);
    if (!existsSync(target)) return { status: 'MISSING', baseline: null, errors: [] };
    const realRoot = realpathSync(path.resolve(repoRoot));
    const realTarget = realpathSync(target);
    const relative = path.relative(realRoot, realTarget);
    if (relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('Drift baseline resolves outside the repository.');
    return { status: 'LOADED', baseline: JSON.parse(readFileSync(realTarget, 'utf8')), errors: [] };
  } catch (error) {
    return { status: 'INVALID', baseline: null, errors: [`Drift baseline could not be loaded safely: ${error.message}`] };
  }
}

export const MISSING_BASELINE_FAILURE = 'No approved historical drift baseline configured while material drift exists.';
