import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadPolicy } from '../baseline/bootstrap-fresh-db.mjs';
import {
  buildDriftBaseline,
  MISSING_BASELINE_FAILURE,
} from './drift-baseline.mjs';
import { runPrepushGate } from './prepush-gate.mjs';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const GIT_EXECUTABLE =
  process.platform === 'win32'
    ? 'C:\\Program Files\\Git\\cmd\\git.exe'
    : '/usr/bin/git';

// Only the files belonging to this governance change may be dirty while the
// candidate is reviewed. Any application, SQL migration, or unrelated file
// keeps the operation fail-closed.
export const EXPECTED_GOVERNANCE_PATHS = Object.freeze([
  'DATABASE_CHANGE_POLICY.md',
  'MIGRATION_CHECKLIST.md',
  'package.json',
  'scripts/database/approve-drift-baseline.mjs',
  'scripts/database/drift-baseline.mjs',
  'scripts/database/drift-baseline.test.mjs',
  'scripts/database/prepush-gate.mjs',
  'scripts/database/review-drift-baseline.mjs',
  'supabase/migration-policy.json',
]);
const BASELINE_ALLOWED_FAILURES = new Set([MISSING_BASELINE_FAILURE]);
const GOVERNANCE_REVIEW_ALLOWED_FAILURES = new Set([
  MISSING_BASELINE_FAILURE,
  'Working tree is not clean',
]);

function outputArgument() {
  const index = process.argv.indexOf('--output');
  return index < 0 ? null : process.argv[index + 1] ?? null;
}

export function resolveCandidatePath(relativePath) {
  if (!relativePath || path.isAbsolute(relativePath) || !relativePath.endsWith('.candidate.json')) {
    throw new Error('Use --output with a relative .candidate.json path.');
  }
  const target = path.resolve(REPO_ROOT, relativePath);
  const relative = path.relative(REPO_ROOT, target);
  if (relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('Candidate path escapes the repository.');
  return target;
}

function gitStatusPaths() {
  const output = execFileSync(GIT_EXECUTABLE, ['status', '--porcelain=v1'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
  });
  return output
    .split(/\r?\n/u)
    .filter(Boolean)
    .map((line) => line.slice(3).replace(/^"(.*)"$/u, '$1').replaceAll('\\', '/'))
    .flatMap((value) => (value.includes(' -> ') ? value.split(' -> ').map((item) => item.trim()) : [value]));
}

export function onlyExpectedGovernanceChanges() {
  const allowed = new Set(EXPECTED_GOVERNANCE_PATHS);
  const paths = gitStatusPaths();
  return paths.length > 0 && paths.every((candidate) => allowed.has(candidate));
}

export function blockingGateFailures(report, allowedFailures = BASELINE_ALLOWED_FAILURES) {
  return report.failures.filter((failure) => {
    return !allowedFailures.has(failure);
  });
}

export function buildCandidate(policy, report) {
  return buildDriftBaseline({
    projectRef: report.linked.ref,
    baselineThroughMigration: policy.immutableThrough,
    differences: report.drift.baselineDifferences,
    status: 'candidate',
  });
}

async function executeBaselineReview(allowedFailures) {
  const policy = loadPolicy(REPO_ROOT);
  const { report } = await runPrepushGate({ allowHighRisk: true });
  const allowDirty = allowedFailures.has('Working tree is not clean') && onlyExpectedGovernanceChanges();
  const effectiveAllowedFailures = allowDirty ? allowedFailures : BASELINE_ALLOWED_FAILURES;
  const failures = blockingGateFailures(report, effectiveAllowedFailures);
  if (failures.length > 0) throw new Error(`Baseline candidate blocked by gate:\n${failures.join('\n')}`);
  if (report.failures.includes('Working tree is not clean') && !allowDirty) {
    throw new Error('Baseline candidate requires a clean working tree or the explicit governance-change review allowance.');
  }
  if (report.drift.baselineDifferences.length === 0) {
    throw new Error('No material historical drift is available for a candidate baseline.');
  }
  return { policy, report, candidate: buildCandidate(policy, report), allowDirty };
}

export function runBaselineReview() {
  return executeBaselineReview(BASELINE_ALLOWED_FAILURES);
}

export function runGovernanceBaselineReview() {
  return executeBaselineReview(GOVERNANCE_REVIEW_ALLOWED_FAILURES);
}

function outputArtifact(candidate, output) {
  if (output) {
    const target = resolveCandidatePath(output);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, `${JSON.stringify(candidate, null, 2)}\n`, { flag: 'wx' });
    process.stdout.write(`Candidate baseline written: ${path.relative(REPO_ROOT, target)}\n`);
  } else {
    process.stdout.write(`${JSON.stringify(candidate, null, 2)}\n`);
  }
}

async function main() {
  const review = process.env.DRIFT_BASELINE_REVIEW_ALLOW_GOVERNANCE_CHANGES === '1'
    ? runGovernanceBaselineReview()
    : runBaselineReview();
  const { candidate } = await review;
  outputArtifact(candidate, outputArgument());
  process.stdout.write('\nCandidate only. Explicit human review and approval are required before configuring the approved baseline path.\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}
