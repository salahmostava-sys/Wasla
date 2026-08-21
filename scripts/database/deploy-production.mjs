#!/usr/bin/env node

// Single supported Production migration deployment path. The orchestration
// core is dependency-injected so every stop condition can be tested without a
// network connection or a real Supabase process.

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadPolicy } from '../baseline/bootstrap-fresh-db.mjs';
import {
  assertProductionProjectRef,
  buildDeploymentConfirmation,
  calculateMigrationBatch,
  checkImmutableCutoffFreshness,
  loadBackupEvidence,
  scanPendingFilesForDataLoss,
  validateBackupEvidence,
} from './deploy-guard.mjs';
import { runPrepushGate } from './prepush-gate.mjs';
import { listPendingLocalMigrations, parseMigrationListOutput } from './prepush-gate-lib.mjs';
import { replayRestoreValidation } from './validate-backup-restore.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SUPABASE_BIN = process.platform === 'win32'
  ? path.join(process.env.APPDATA ?? '', 'npm', 'supabase.cmd')
  : 'supabase';

function runCommand(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, encoding: 'utf8', stdio: 'pipe' });
  return {
    ok: result.status === 0,
    output: `${result.stdout ?? ''}${result.stderr ?? ''}`.trim(),
  };
}

function defaultDependencies(repoRoot) {
  return {
    loadPolicy,
    runPrepushGate,
    readLinkedProjectRef: () => {
      const refPath = path.join(repoRoot, 'supabase', '.temp', 'project-ref');
      return existsSync(refPath) ? readFileSync(refPath, 'utf8').trim() : null;
    },
    readHeadSha: () => {
      const result = runCommand('git', ['rev-parse', 'HEAD'], repoRoot);
      if (!result.ok || !/^[0-9a-f]{40}$/iu.test(result.output)) throw new Error('Could not resolve repository HEAD for deployment confirmation.');
      return result.output.toLowerCase();
    },
    runSupabase: (args) => runCommand(SUPABASE_BIN, args, repoRoot),
    beforeFinalVerification: () => {},
  };
}

function stopped(report, status = 'FAILED') {
  return { report, status, exitCode: 1 };
}

function addFailure(report, message) {
  report.failures.push(message);
}

function affectedRelations(findings) {
  return [...new Set(findings.flatMap((item) => item.affectedRelations))].sort();
}

function latestRemoteVersion(rows) {
  const versions = rows.map((row) => row.remote).filter(Boolean).sort();
  return versions.at(-1) ?? null;
}

function buildMigrationBatchSnapshot({ repoRoot, policy, gate }) {
  const remoteRows = parseMigrationListOutput(gate.report.migrationHistory?.raw ?? '');
  const remoteLatest = gate.report.remote?.latest ?? latestRemoteVersion(remoteRows);
  const migrationsDirectory = path.join(repoRoot, policy.migrationsDirectory ?? 'supabase/migrations');
  const localPendingFilenames = existsSync(migrationsDirectory)
    ? listPendingLocalMigrations(migrationsDirectory, policy.immutableThrough)
    : [];
  const remoteApplied = new Set(remoteRows.map((row) => row.remote).filter(Boolean));
  const discoveredFilenames = remoteRows.length > 0
    ? localPendingFilenames.filter((filename) => !remoteApplied.has(filename.slice(0, 14)))
    : localPendingFilenames;
  const gatePendingFilePaths = [...(gate.report.pending?.files ?? [])].filter((filePath) => existsSync(filePath));
  const pendingFilePaths = remoteRows.length > 0 || discoveredFilenames.length > 0
    ? discoveredFilenames.map((filename) => path.join(migrationsDirectory, filename))
    : gatePendingFilePaths;
  const batch = calculateMigrationBatch({ repoRoot, pendingFilePaths });
  return { pendingFilePaths, batch, remoteLatest, remoteRows };
}

async function discoverMigrationBatchSnapshot({ runtime, repoRoot, policy }) {
  const gate = await runtime.runPrepushGate({ allowHighRisk: true });
  return { gate, snapshot: buildMigrationBatchSnapshot({ repoRoot, policy, gate }) };
}

function sameMigrationBatchSnapshot(left, right) {
  return JSON.stringify({
    batch: left.batch,
    remoteLatest: left.remoteLatest,
    remoteRows: left.remoteRows,
  }) === JSON.stringify({
    batch: right.batch,
    remoteLatest: right.remoteLatest,
    remoteRows: right.remoteRows,
  });
}

export async function runProductionDeployment({ repoRoot = REPO_ROOT, env = process.env, deps = {} } = {}) {
  const runtime = { ...defaultDependencies(repoRoot), ...deps };
  const report = {
    failures: [],
    steps: {},
    deployment: { phase: 'PRECHECK', pushAttempted: false, pushCompleted: false, policyState: 'CURRENT' },
  };
  const policy = runtime.loadPolicy(repoRoot);

  const initialDiscovery = await discoverMigrationBatchSnapshot({ runtime, repoRoot, policy });
  const { gate, snapshot: initialSnapshot } = initialDiscovery;
  report.steps.prepushGate = {
    pass: gate.exitCode === 0,
    recommendation: gate.report.recommendation,
    risk: gate.report.risk.level,
  };
  if (gate.exitCode !== 0) {
    addFailure(report, 'The pre-push database gate did not pass. Resolve its prerequisite failures before deploying.');
    return stopped(report);
  }

  const initialRef = assertProductionProjectRef({
    linkedRef: gate.report.linked.ref,
    expectedRef: policy.productionProjectRef,
  });
  report.steps.initialProductionProjectRef = initialRef;
  if (!initialRef.ok) {
    report.failures.push(...initialRef.errors);
    return stopped(report);
  }

  const initialCutoff = checkImmutableCutoffFreshness({
    policyImmutableThrough: policy.immutableThrough,
    remoteLatest: initialSnapshot.remoteLatest,
  });
  report.steps.initialImmutableCutoff = initialCutoff;
  if (initialCutoff.stale) {
    addFailure(report, initialCutoff.reason);
    report.deployment.phase = 'BLOCKED';
    report.deployment.policyState = 'UPDATE_REQUIRED';
    return stopped(report, 'POLICY_UPDATE_REQUIRED_BEFORE_DEPLOYMENT');
  }

  const { pendingFilePaths, batch } = initialSnapshot;
  report.steps.migrationBatch = batch;
  const dataLossFindings = scanPendingFilesForDataLoss(pendingFilePaths);
  const relations = affectedRelations(dataLossFindings);
  report.steps.dataLossFindings = dataLossFindings.map((item) => ({
    file: path.relative(repoRoot, item.file).replaceAll('\\', '/'),
    findings: item.findings,
  }));

  const highRisk = gate.report.risk.level === 'HIGH';
  const acknowledged = env.DEPLOY_HIGH_RISK_ACK === 'ACKNOWLEDGED';
  report.steps.highRiskAcknowledgement = { required: highRisk, pass: !highRisk || acknowledged };
  if (highRisk && !acknowledged) {
    addFailure(report, 'HIGH-risk migrations require explicit human acknowledgement with DEPLOY_HIGH_RISK_ACK=ACKNOWLEDGED.');
  }

  if (highRisk || dataLossFindings.length > 0) {
    if (!env.BACKUP_EVIDENCE_PATH) {
      addFailure(report, 'HIGH-risk or data-mutating migrations require verified backup evidence under .backups/.');
    } else {
      const loaded = loadBackupEvidence({ repoRoot, evidencePath: env.BACKUP_EVIDENCE_PATH });
      if (!loaded.ok) report.failures.push(...loaded.errors);
      else {
        const verified = validateBackupEvidence({
          repoRoot,
          evidence: loaded.evidence,
          expectedBatch: batch,
          expectedRelations: relations,
        });
        report.steps.backupEvidence = { path: env.BACKUP_EVIDENCE_PATH, pass: verified.ok };
        if (!verified.ok) report.failures.push(...verified.errors);
        else {
          try {
            const replay = replayRestoreValidation({
              repoRoot,
              restoreValidation: loaded.evidence.restoreValidation,
            });
            report.steps.restoreReplay = { pass: replay.ok, restoredRelations: replay.restoredRelations };
            if (!replay.ok) report.failures.push(...replay.errors);
          } catch (error) {
            report.steps.restoreReplay = { pass: false };
            addFailure(report, `Independent restore replay failed: ${error.message}`);
          }
        }
      }
    }
  }

  if (report.failures.length > 0) return stopped(report);

  const headSha = runtime.readHeadSha();
  const requiredConfirmation = buildDeploymentConfirmation({
    projectRef: policy.productionProjectRef,
    headSha,
    pendingVersions: batch.versions,
    batchDigest: batch.digest,
  });
  report.steps.confirmation = {
    required: requiredConfirmation,
    provided: env.DEPLOY_CONFIRMATION ?? null,
    pass: env.DEPLOY_CONFIRMATION === requiredConfirmation,
  };
  if (env.DEPLOY_CONFIRMATION !== requiredConfirmation) {
    addFailure(report, `Type the exact current confirmation into DEPLOY_CONFIRMATION: ${requiredConfirmation}`);
    return stopped(report, 'READY_FOR_CONFIRMATION');
  }

  runtime.beforeFinalVerification();

  // Critical section: re-read every mutable identity immediately before the
  // process spawn. Any change invalidates the confirmation and suppresses push.
  const freshRef = assertProductionProjectRef({
    linkedRef: runtime.readLinkedProjectRef(),
    expectedRef: policy.productionProjectRef,
  });
  report.steps.finalProductionProjectRef = freshRef;
  if (!freshRef.ok) {
    report.failures.push(...freshRef.errors);
    return stopped(report);
  }

  const freshHead = runtime.readHeadSha();
  if (freshHead !== headSha) {
    addFailure(report, `Repository HEAD changed after confirmation (${headSha} -> ${freshHead}); generate a new confirmation.`);
    return stopped(report);
  }

  let finalDiscovery;
  try {
    finalDiscovery = await discoverMigrationBatchSnapshot({ runtime, repoRoot, policy });
  } catch (error) {
    addFailure(report, `Final pending migration rediscovery failed; push suppressed: ${error.message}`);
    return stopped(report, 'BATCH_CHANGED');
  }
  report.steps.finalPrepushGate = {
    pass: finalDiscovery.gate.exitCode === 0,
    recommendation: finalDiscovery.gate.report.recommendation,
    risk: finalDiscovery.gate.report.risk.level,
  };
  if (finalDiscovery.gate.exitCode !== 0) {
    addFailure(report, 'The final pre-push rediscovery did not pass; push is suppressed.');
    return stopped(report);
  }
  report.steps.finalMigrationBatch = finalDiscovery.snapshot.batch;
  report.steps.finalRemoteMigrationState = {
    latest: finalDiscovery.snapshot.remoteLatest,
    rows: finalDiscovery.snapshot.remoteRows,
  };
  if (!sameMigrationBatchSnapshot(initialSnapshot, finalDiscovery.snapshot)) {
    addFailure(report, 'Pending migration batch changed after evidence/confirmation; generate new backup evidence and confirmation.');
    return stopped(report, 'BATCH_CHANGED');
  }

  report.deployment.phase = 'PUSH';
  report.deployment.pushAttempted = true;
  const push = runtime.runSupabase(['db', 'push', '--linked']);
  report.steps.push = push;
  if (!push.ok) {
    addFailure(report, `Supabase database push failed: ${push.output}`);
    addFailure(report, 'STOPPED: no automatic retry and no migration repair.');
    return stopped(report);
  }
  report.deployment.pushCompleted = true;
  report.deployment.phase = 'POST_DEPLOY_CHECKS';

  const postList = runtime.runSupabase(['migration', 'list', '--linked']);
  report.steps.postPushMigrationList = postList;
  if (!postList.ok) {
    addFailure(report, `Post-push migration history check failed: ${postList.output}`);
    return stopped(report);
  }
  const rows = parseMigrationListOutput(postList.output);
  report.steps.postPushMigrationRows = rows;
  if (rows.length === 0) {
    addFailure(report, 'Post-push migration history output could not be parsed; governance state is ambiguous.');
    return stopped(report);
  }
  const stillPending = batch.versions.filter((version) => !rows.some((row) => row.remote === version));
  report.steps.stillPendingAfterPush = stillPending;
  if (stillPending.length > 0) {
    addFailure(report, `Migrations still pending after push: ${stillPending.join(', ')}`);
    return stopped(report);
  }

  const remoteLatest = latestRemoteVersion(rows);
  const postCutoff = checkImmutableCutoffFreshness({
    policyImmutableThrough: policy.immutableThrough,
    remoteLatest,
  });
  report.steps.postPushImmutableCutoff = { ...postCutoff, remoteLatest };
  if (postCutoff.stale) {
    addFailure(report, postCutoff.reason);
    report.deployment.policyState = 'UPDATE_REQUIRED';
    return stopped(report, 'POLICY_UPDATE_REQUIRED_AFTER_DEPLOYMENT');
  }
  report.deployment.phase = 'COMPLETE';
  return { report, status: 'DEPLOYED', exitCode: 0 };
}

export function deploymentMessage(deploymentResult) {
  if (deploymentResult.status === 'POLICY_UPDATE_REQUIRED_BEFORE_DEPLOYMENT') {
    return 'DEPLOYMENT BLOCKED — MIGRATION POLICY UPDATE REQUIRED.';
  }
  if (deploymentResult.status === 'BATCH_CHANGED') {
    return 'DEPLOYMENT BLOCKED — PENDING MIGRATION BATCH CHANGED. REVIEW AND CONFIRM THE NEW BATCH.';
  }
  if (deploymentResult.status === 'POLICY_UPDATE_REQUIRED_AFTER_DEPLOYMENT') {
    return 'DATABASE DEPLOYMENT COMPLETE. POST-DEPLOY POLICY UPDATE REQUIRED.';
  }
  if (deploymentResult.exitCode === 0) return 'DEPLOYMENT GATE: PASS';
  if (deploymentResult.report.deployment?.pushCompleted) {
    return 'DATABASE DEPLOYMENT COMPLETE. POST-DEPLOY GOVERNANCE CHECK FAILED.';
  }
  return 'DEPLOYMENT GATE: FAIL — STOPPED. No migration repair, retry, or manual mutation.';
}

function printResult(result) {
  process.stdout.write(`${JSON.stringify(result.report, null, 2)}\n`);
  process.stdout.write(`\n${deploymentMessage(result)}\n`);
  process.exitCode = result.exitCode;
}

async function main() {
  printResult(await runProductionDeployment());
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    process.stderr.write(`${error.stack ?? error.message}\n`);
    process.exitCode = 1;
  });
}
