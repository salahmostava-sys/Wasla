#!/usr/bin/env node

import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { bootstrapFreshDatabase, loadPolicy } from '../baseline/bootstrap-fresh-db.mjs';
import {
  classifyAppliedStateDifferences,
  determinePrepushExitCode,
  runPrepushGate,
} from './prepush-gate.mjs';
import { parseCatalogQueryOutput } from './prepush-gate-lib.mjs';
import { compareWaslaCatalogs, loadOwnershipManifest } from './prepush-ownership.mjs';
import { classifySecurityRemediationAllowance } from './security-remediation-allowance.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const CONFLICT_FAILURE = /^T4 migration conflicts detected \(\d+ unapproved\); historical drift baselines cannot authorize conflicts\.$/u;
const BASELINE_FAILURE = /^DRIFT BASELINE MISMATCH:/u;

export function applyExactSecurityRemediationFailures({
  gate,
  allowance,
  replay,
  allowHighRisk = false,
}) {
  if (!allowance?.approved || !replay?.pass) return gate;

  const failures = [...(gate.report.failures ?? [])];
  const pendingConflicts = Array.isArray(gate.report.drift?.pendingConflicts)
    ? gate.report.drift.pendingConflicts
    : [];
  const hasPendingConflicts = pendingConflicts.length > 0;
  const hasConflictFailure = failures.some((failure) => CONFLICT_FAILURE.test(failure));
  const canSuppressConflictFailure = hasPendingConflicts && hasConflictFailure;
  const shouldSuppressFailure = (failure) => BASELINE_FAILURE.test(failure) ||
    (CONFLICT_FAILURE.test(failure) && canSuppressConflictFailure);
  const suppressed = failures.filter(shouldSuppressFailure);

  // The allowance is useful only for the exact reviewed blocked state. If either
  // blocker changed wording/state, or a new mechanism produced a different
  // failure, keep the original fail-closed result unchanged.
  if (suppressed.length === 0) return gate;

  const remaining = failures.filter((failure) => !shouldSuppressFailure(failure));
  gate.report.failures = remaining;
  gate.report.drift.securityRemediationSuppressedFailures = suppressed;
  gate.report.drift.securityRemediationAllowance = allowance;
  gate.report.drift.securityRemediationReplay = replay;
  gate.report.recommendation = remaining.length > 0
    ? 'DO NOT PUSH'
    : gate.report.reviewRequired
      ? 'HUMAN REVIEW REQUIRED'
      : gate.report.pending?.filenames?.length > 0
        ? 'SAFE TO PUSH'
        : 'SAFE TO PUSH (no pending migrations)';
  gate.exitCode = determinePrepushExitCode(gate.report, { allowHighRisk });
  return gate;
}

async function verifyExplicitSecurityReplay({ report, requiredSqlTests }) {
  try {
    const result = await bootstrapFreshDatabase({
      repoRoot: REPO_ROOT,
      extraMigrationFilenames: report.pending.filenames,
      sqlTestFilter: requiredSqlTests,
    });
    if (result.skipped) {
      return { pass: false, status: 'SKIPPED', reason: result.reason };
    }
    return {
      pass: true,
      status: 'PASS',
      pgTapPassed: result.pgTapPassed,
      requiredSqlTests: [...requiredSqlTests],
      extraMigrationVersions: result.extraMigrationVersions ?? [],
    };
  } catch (error) {
    return { pass: false, status: 'FAIL', reason: error.message };
  }
}

export async function runSecurityRemediationPrepushGate({ allowHighRisk = false } = {}) {
  const gate = await runPrepushGate({ allowHighRisk });
  const policy = loadPolicy(REPO_ROOT);
  const report = gate.report;

  // Production migration history must still be pinned to the reviewed boundary.
  if (report.remote?.latest !== policy.immutableThrough) return gate;
  if (!report.linked?.verified) return gate;
  if (!report.localReplay?.preCatalog) return gate;
  if ((report.drift?.unknown ?? []).length > 0) return gate;

  let remoteCatalog;
  try {
    remoteCatalog = parseCatalogQueryOutput(report.drift.raw);
  } catch {
    return gate;
  }

  const ownership = loadOwnershipManifest(REPO_ROOT);
  const preStateDrift = compareWaslaCatalogs(
    report.localReplay.preCatalog,
    remoteCatalog,
    ownership,
  ).material;
  const appliedState = classifyAppliedStateDifferences({
    policy,
    differences: preStateDrift,
  });

  const allowance = classifySecurityRemediationAllowance({
    policy,
    projectRef: report.linked.ref,
    immutableThrough: policy.immutableThrough,
    pendingBatch: report.drift.pendingBatch,
    currentDifferences: appliedState.unexplained,
    conflicts: report.drift.pendingConflicts,
  });
  report.drift.securityRemediationAllowance = allowance;
  if (!allowance.approved) return gate;

  const replay = await verifyExplicitSecurityReplay({
    report,
    requiredSqlTests: allowance.requiredSqlTests,
  });
  report.drift.securityRemediationReplay = replay;
  if (!replay.pass) return gate;

  return applyExactSecurityRemediationFailures({
    gate,
    allowance,
    replay,
    allowHighRisk,
  });
}

function printSecurityResult(result) {
  const allowance = result.report.drift.securityRemediationAllowance;
  const replay = result.report.drift.securityRemediationReplay;
  process.stdout.write('\n=== EXACT SECURITY REMEDIATION GATE ===\n');
  process.stdout.write(`ALLOWANCE: ${allowance?.approved ? 'MATCH' : 'NO MATCH'}\n`);
  process.stdout.write(`DRIFT: ${allowance?.currentDriftCount ?? 'unverified'} / ${allowance?.currentDriftHash ?? 'unverified'}\n`);
  process.stdout.write(`BATCH: ${allowance?.batchDigest ?? result.report.drift.pendingBatch?.digest ?? 'unverified'}\n`);
  process.stdout.write(`EXPLICIT SECURITY REPLAY: ${replay?.status ?? 'NOT RUN'}\n`);
  process.stdout.write(`REMAINING FAILURES: ${result.report.failures.length}\n`);
  process.stdout.write(`FINAL EXIT: ${result.exitCode === 0 ? 'PASS' : 'BLOCKED'}\n`);
  process.stdout.write('NO PRODUCTION DATABASE CHANGES WERE PERFORMED.\n');
}

async function main() {
  const result = await runSecurityRemediationPrepushGate();
  printSecurityResult(result);
  process.exitCode = result.exitCode;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    process.stderr.write(`${error.stack ?? error.message}\n`);
    process.exitCode = 1;
  });
}
