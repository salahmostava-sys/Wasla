import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  approveDriftBaseline,
  verifyDriftBaselineCandidate,
} from './drift-baseline.mjs';
import {
  REPO_ROOT,
  runBaselineReview,
  runGovernanceBaselineReview,
  resolveCandidatePath,
} from './review-drift-baseline.mjs';

function argument(name) {
  const index = process.argv.indexOf(name);
  return index < 0 ? null : process.argv[index + 1] ?? null;
}

function requiredArgument(name) {
  const value = argument(name);
  if (!value) throw new Error(`Missing required argument ${name}.`);
  return value;
}

function resolveApprovedPath(relativePath) {
  if (!relativePath || path.isAbsolute(relativePath)) throw new Error('Approved baseline path must be relative.');
  const target = path.resolve(REPO_ROOT, relativePath);
  const relative = path.relative(REPO_ROOT, target);
  if (relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('Approved baseline path escapes the repository.');
  return target;
}

function readCandidate(relativePath) {
  const target = resolveCandidatePath(relativePath);
  if (!existsSync(target)) throw new Error(`Candidate baseline does not exist: ${relativePath}`);
  try {
    return JSON.parse(readFileSync(target, 'utf8'));
  } catch (error) {
    throw new Error(`Candidate baseline is not valid JSON: ${error.message}`);
  }
}

function pendingIdentity(item) {
  return [item.section, item.id, item.kind, item.field ?? ''].join('|');
}

function candidateContainsPendingEntries(candidate, report) {
  const pending = new Set((report.drift.expectedPending ?? []).map(pendingIdentity));
  return (candidate.drift_entries ?? []).some((entry) => pending.has(pendingIdentity(entry)));
}

function assertMetadataOnly(candidate) {
  const serialized = JSON.stringify(candidate);
  const forbidden = [
    /postgres(?:ql)?:\/\/[^"\s]+/iu,
    /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/u,
    /\b\d{8,12}:[A-Za-z0-9_-]{30,}\b/u,
    /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/iu,
  ];
  if (forbidden.some((pattern) => pattern.test(serialized))) {
    throw new Error('Candidate baseline contains a forbidden sensitive-data marker.');
  }
}

async function main() {
  if (argument('--acknowledge') !== 'APPROVED') {
    throw new Error('Explicit approval requires --acknowledge APPROVED.');
  }
  const candidatePath = requiredArgument('--candidate');
  const approvedBy = requiredArgument('--by');
  const approvalReason = requiredArgument('--reason');
  const review = process.argv.includes('--allow-governance-changes')
    ? runGovernanceBaselineReview()
    : runBaselineReview();
  const { policy, report } = await review;
  const candidate = readCandidate(candidatePath);

  assertMetadataOnly(candidate);
  if (candidateContainsPendingEntries(candidate, report)) {
    throw new Error('Candidate contains an entry attributed to the pending migration; T4 cannot be absorbed into the historical baseline.');
  }
  const identity = verifyDriftBaselineCandidate({
    baseline: candidate,
    projectRef: report.linked.ref,
    baselineThroughMigration: policy.immutableThrough,
    differences: report.drift.baselineDifferences,
  });
  if (!identity.ok) throw new Error(`Candidate identity does not match the current read-only gate:\n${identity.errors.join('\n')}`);

  const approvedRelativePath = policy.approvedHistoricalDriftBaseline;
  if (!approvedRelativePath) throw new Error('Migration policy does not define an approved historical drift baseline path.');
  const target = resolveApprovedPath(approvedRelativePath);
  if (existsSync(target)) throw new Error(`Approved drift baseline already exists: ${approvedRelativePath}`);
  const approved = approveDriftBaseline({
    candidate,
    approvedAt: new Date().toISOString(),
    approvedBy,
    approvalReason,
  });
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, `${JSON.stringify(approved, null, 2)}\n`, { flag: 'wx' });
  process.stdout.write(`Approved baseline written: ${approvedRelativePath}\n`);
  process.stdout.write(`Approved fingerprint: ${approved.canonical_drift_hash}\n`);
  process.stdout.write(`Approved drift count: ${approved.drift_count}\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}
