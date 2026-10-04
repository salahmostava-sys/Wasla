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
import { validateApplicationBackup } from './application-backup-restore.mjs';
import { determineRecoveryMode, RECOVERY_MODES } from './schema-only-recovery.mjs';
import { pendingConflictApprovalIdentity } from './pending-conflict-allowance.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export function resolveSupabaseInvocation(args, {
  platform = process.platform,
  appData = process.env.APPDATA ?? '',
  nodeExecutable = process.execPath,
} = {}) {
  if (platform !== 'win32') return { file: 'supabase', args };
  const entrypoint = path.join(appData, 'npm', 'node_modules', 'supabase', 'dist', 'supabase.js');
  return { file: nodeExecutable, args: [entrypoint, ...args] };
}

export function runChildProcess({ file, args, cwd }) {
  const execution = spawnSync(file, args, { cwd, encoding: 'utf8', stdio: 'pipe' });
  const output = [execution.stdout, execution.stderr, execution.error?.message]
    .filter(Boolean)
    .join('\n')
    .trim();
  return {
    ok: execution.status === 0 && !execution.error,
    output,
  };
}

export function runSupabaseCli(args, { cwd = REPO_ROOT, ...invocationOptions } = {}) {
  return runChildProcess({ ...resolveSupabaseInvocation(args, invocationOptions), cwd });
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
      const execution = runChildProcess({ file: 'git', args: ['rev-parse', 'HEAD'], cwd: repoRoot });
      if (!execution.ok || !/^[0-9a-f]{40}$/iu.test(execution.output)) throw new Error('Could not resolve repository HEAD for deployment confirmation.');
      return execution.output.toLowerCase();
    },
    runSupabase: (args) => runSupabaseCli(args, { cwd: repoRoot }),
    validateApplicationBackup,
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
  return [...new Set(findings.flatMap((item) => item.affectedRelations))]
    .sort((left, right) => left.localeCompare(right));
}

function latestRemoteVersion(rows) {
  const versions = rows.map((row) => row.remote).filter(Boolean).sort((left, right) => left.localeCompare(right));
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
  const approvedPendingConflicts = (gate.report.drift?.approvedPendingConflicts ?? [])
    .map(pendingConflictApprovalIdentity).sort();
  return { pendingFilePaths, batch, remoteLatest, remoteRows, approvedPendingConflicts };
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
    approvedPendingConflicts: left.approvedPendingConflicts,
  }) === JSON.stringify({
    batch: right.batch,
    remoteLatest: right.remoteLatest,
    remoteRows: right.remoteRows,
    approvedPendingConflicts: right.approvedPendingConflicts,
  });
}

function expectedBaselineFingerprint({ repoRoot, policy }) {
  const baselinePath = path.resolve(repoRoot, policy.approvedHistoricalDriftBaseline ?? '');
  return JSON.parse(readFileSync(baselinePath, 'utf8')).canonical_drift_hash;
}

function replaySchemaOnlyRestore({ runtime, repoRoot, evidence, projectRef, report }) {
  const inputs = evidence.backup?.applicationRestoreInputs;
  try {
    const replay = runtime.validateApplicationBackup({
      repoRoot,
      schemaPath: inputs?.schemaPath,
      dataPath: inputs?.dataPath,
      sourceProjectRef: evidence.backup?.sourceProjectRef,
      expectedProjectRef: projectRef,
    });
    const pass = replay.status === 'passed' && replay.applicationFailures === 0 && replay.unknownErrors === 0;
    report.steps.applicationRestoreReplay = {
      pass,
      managedGapCount: replay.managedGaps?.length ?? 0,
      unknownErrorCount: replay.unknownErrors ?? null,
    };
    if (!pass) addFailure(report, 'Independent application-owned backup restore failed.');
  } catch (error) {
    report.steps.applicationRestoreReplay = { pass: false };
    addFailure(report, `Independent application-owned backup restore failed: ${error.message}`);
  }
}

function verifyBackupEvidence({ runtime, repoRoot, policy, evidencePath, batch, relations, recoveryMode, gate, report }) {
  const loaded = loadBackupEvidence({ repoRoot, evidencePath });
  if (!loaded.ok) {
    report.failures.push(...loaded.errors);
    return;
  }
  const schemaOnly = loaded.evidence.recoveryMode === RECOVERY_MODES.HIGH_RISK_SCHEMA_ONLY;
  const evidenceMode = schemaOnly
    ? RECOVERY_MODES.HIGH_RISK_SCHEMA_ONLY
    : RECOVERY_MODES.DATA_MUTATING_OR_DESTRUCTIVE;
  if (evidenceMode !== recoveryMode) {
    addFailure(report, `Backup evidence recovery mode ${evidenceMode} does not match required mode ${recoveryMode}.`);
    return;
  }
  const verified = validateBackupEvidence({
    repoRoot,
    evidence: loaded.evidence,
    expectedBatch: batch,
    expectedRelations: relations,
    expectedProjectRef: policy.productionProjectRef,
    expectedImmutableThrough: policy.immutableThrough,
    expectedBaselineFingerprint: schemaOnly ? expectedBaselineFingerprint({ repoRoot, policy }) : undefined,
    expectedApprovedPendingConflicts: gate.report.drift?.approvedPendingConflicts ?? [],
  });
  report.steps.backupEvidence = { path: evidencePath, pass: verified.ok };
  if (!verified.ok) {
    report.failures.push(...verified.errors);
    return;
  }
  if (schemaOnly) {
    replaySchemaOnlyRestore({ runtime, repoRoot, evidence: loaded.evidence, projectRef: policy.productionProjectRef, report });
    return;
  }
  try {
    const replay = replayRestoreValidation({ repoRoot, restoreValidation: loaded.evidence.restoreValidation });
    report.steps.restoreReplay = { pass: replay.ok, restoredRelations: replay.restoredRelations };
    if (!replay.ok) report.failures.push(...replay.errors);
  } catch (error) {
    report.steps.restoreReplay = { pass: false };
    addFailure(report, `Independent restore replay failed: ${error.message}`);
  }
}

function verifyRiskControls({ runtime, env, repoRoot, policy, gate, batch, relations, dataLossFindings, report }) {
  const highRisk = gate.report.risk.level === 'HIGH';
  const acknowledged = env.DEPLOY_HIGH_RISK_ACK === 'ACKNOWLEDGED';
  report.steps.highRiskAcknowledgement = { required: highRisk, pass: !highRisk || acknowledged };
  if (highRisk && !acknowledged) {
    addFailure(report, 'HIGH-risk migrations require explicit human acknowledgement with DEPLOY_HIGH_RISK_ACK=ACKNOWLEDGED.');
  }
  if (!highRisk && dataLossFindings.length === 0) return;
  const recovery = determineRecoveryMode({
    riskLevel: gate.report.risk.level,
    affectedRelations: relations,
    dataLossFindings,
    destructiveFindings: dataLossFindings.flatMap((item) => item.findings ?? []),
    riskFindings: gate.report.risk.findings,
  });
  report.steps.recoveryMode = recovery;
  if (highRisk && !recovery.allowed && relations.length === 0 && dataLossFindings.length === 0) {
    addFailure(report, 'HIGH-risk migration cannot use schema-only recovery because its risk is not limited to reviewed schema/security operations.');
    return;
  }
  if (!env.BACKUP_EVIDENCE_PATH) {
    addFailure(report, 'HIGH-risk or data-mutating migrations require verified backup evidence under .backups/.');
    return;
  }
  verifyBackupEvidence({
    runtime,
    repoRoot,
    policy,
    evidencePath: env.BACKUP_EVIDENCE_PATH,
    batch,
    relations,
    recoveryMode: recovery.mode,
    gate,
    report,
  });
}

async function prepareDeployment({ runtime, repoRoot, policy, env, report }) {
  const initialDiscovery = await discoverMigrationBatchSnapshot({ runtime, repoRoot, policy });
  const { gate, snapshot: initialSnapshot } = initialDiscovery;
  report.steps.prepushGate = { pass: gate.exitCode === 0, recommendation: gate.report.recommendation, risk: gate.report.risk.level };
  if (gate.exitCode !== 0) {
    addFailure(report, 'The pre-push database gate did not pass. Resolve its prerequisite failures before deploying.');
    return { failure: stopped(report) };
  }
  const initialRef = assertProductionProjectRef({ linkedRef: gate.report.linked.ref, expectedRef: policy.productionProjectRef });
  report.steps.initialProductionProjectRef = initialRef;
  if (!initialRef.ok) {
    report.failures.push(...initialRef.errors);
    return { failure: stopped(report) };
  }
  const initialCutoff = checkImmutableCutoffFreshness({ policyImmutableThrough: policy.immutableThrough, remoteLatest: initialSnapshot.remoteLatest });
  report.steps.initialImmutableCutoff = initialCutoff;
  if (initialCutoff.stale) {
    addFailure(report, initialCutoff.reason);
    report.deployment.phase = 'BLOCKED';
    report.deployment.policyState = 'UPDATE_REQUIRED';
    return { failure: stopped(report, 'POLICY_UPDATE_REQUIRED_BEFORE_DEPLOYMENT') };
  }
  const { pendingFilePaths, batch } = initialSnapshot;
  report.steps.migrationBatch = batch;
  const dataLossFindings = scanPendingFilesForDataLoss(pendingFilePaths);
  const relations = affectedRelations(dataLossFindings);
  report.steps.dataLossFindings = dataLossFindings.map((item) => ({ file: path.relative(repoRoot, item.file).replaceAll('\\', '/'), findings: item.findings }));
  verifyRiskControls({ runtime, env, repoRoot, policy, gate, batch, relations, dataLossFindings, report });
  if (report.failures.length > 0) return { failure: stopped(report) };
  const headSha = runtime.readHeadSha();
  const requiredConfirmation = buildDeploymentConfirmation({ projectRef: policy.productionProjectRef, headSha, pendingVersions: batch.versions, batchDigest: batch.digest });
  report.steps.confirmation = { required: requiredConfirmation, provided: env.DEPLOY_CONFIRMATION ?? null, pass: env.DEPLOY_CONFIRMATION === requiredConfirmation };
  if (env.DEPLOY_CONFIRMATION !== requiredConfirmation) {
    addFailure(report, `Type the exact current confirmation into DEPLOY_CONFIRMATION: ${requiredConfirmation}`);
    return { failure: stopped(report, 'READY_FOR_CONFIRMATION') };
  }
  return { initialSnapshot, batch, headSha };
}

async function verifyFinalState({ runtime, repoRoot, policy, initialSnapshot, headSha, report }) {
  runtime.beforeFinalVerification();
  const freshRef = assertProductionProjectRef({ linkedRef: runtime.readLinkedProjectRef(), expectedRef: policy.productionProjectRef });
  report.steps.finalProductionProjectRef = freshRef;
  if (!freshRef.ok) {
    report.failures.push(...freshRef.errors);
    return { failure: stopped(report) };
  }
  const freshHead = runtime.readHeadSha();
  if (freshHead !== headSha) {
    addFailure(report, `Repository HEAD changed after confirmation (${headSha} -> ${freshHead}); generate a new confirmation.`);
    return { failure: stopped(report) };
  }
  let finalDiscovery;
  try {
    finalDiscovery = await discoverMigrationBatchSnapshot({ runtime, repoRoot, policy });
  } catch (error) {
    addFailure(report, `Final pending migration rediscovery failed; push suppressed: ${error.message}`);
    return { failure: stopped(report, 'BATCH_CHANGED') };
  }
  const { gate, snapshot } = finalDiscovery;
  report.steps.finalPrepushGate = { pass: gate.exitCode === 0, recommendation: gate.report.recommendation, risk: gate.report.risk.level };
  if (gate.exitCode !== 0) {
    addFailure(report, 'The final pre-push rediscovery did not pass; push is suppressed.');
    return { failure: stopped(report) };
  }
  report.steps.finalMigrationBatch = snapshot.batch;
  report.steps.finalRemoteMigrationState = { latest: snapshot.remoteLatest, rows: snapshot.remoteRows };
  if (!sameMigrationBatchSnapshot(initialSnapshot, snapshot)) {
    addFailure(report, 'Pending migration batch changed after evidence/confirmation; generate new backup evidence and confirmation.');
    return { failure: stopped(report, 'BATCH_CHANGED') };
  }
  return { batch: snapshot.batch };
}

function verifyPostDeployment({ runtime, policy, batch, report }) {
  const postList = runtime.runSupabase(['migration', 'list', '--linked']);
  report.steps.postPushMigrationList = postList;
  if (!postList.ok) {
    addFailure(report, `Post-push migration history check failed: ${postList.output}`);
    return false;
  }
  const rows = parseMigrationListOutput(postList.output);
  report.steps.postPushMigrationRows = rows;
  if (rows.length === 0) {
    addFailure(report, 'Post-push migration history output could not be parsed; governance state is ambiguous.');
    return false;
  }
  const stillPending = batch.versions.filter((version) => !rows.some((row) => row.remote === version));
  report.steps.stillPendingAfterPush = stillPending;
  if (stillPending.length > 0) {
    addFailure(report, `Migrations still pending after push: ${stillPending.join(', ')}`);
    return false;
  }
  const remoteLatest = latestRemoteVersion(rows);
  const postCutoff = checkImmutableCutoffFreshness({ policyImmutableThrough: policy.immutableThrough, remoteLatest });
  report.steps.postPushImmutableCutoff = { ...postCutoff, remoteLatest };
  if (!postCutoff.stale) return true;
  addFailure(report, postCutoff.reason);
  report.deployment.policyState = 'UPDATE_REQUIRED';
  return false;
}

function pushAndVerify({ runtime, policy, batch, report }) {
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
  if (!verifyPostDeployment({ runtime, policy, batch, report })) {
    const status = report.deployment.policyState === 'UPDATE_REQUIRED' ? 'POLICY_UPDATE_REQUIRED_AFTER_DEPLOYMENT' : 'FAILED';
    return stopped(report, status);
  }
  report.deployment.phase = 'COMPLETE';
  return { report, status: 'DEPLOYED', exitCode: 0 };
}

export async function runProductionDeployment({ repoRoot = REPO_ROOT, env = process.env, deps = {} } = {}) {
  const runtime = { ...defaultDependencies(repoRoot), ...deps };
  const report = {
    failures: [],
    steps: {},
    deployment: { phase: 'PRECHECK', pushAttempted: false, pushCompleted: false, policyState: 'CURRENT' },
  };
  const policy = runtime.loadPolicy(repoRoot);

  const prepared = await prepareDeployment({ runtime, repoRoot, policy, env, report });
  if (prepared.failure) return prepared.failure;
  const { initialSnapshot, batch, headSha } = prepared;

  const finalState = await verifyFinalState({ runtime, repoRoot, policy, initialSnapshot, headSha, report });
  if (finalState.failure) return finalState.failure;
  return pushAndVerify({ runtime, policy, batch, report });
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
  try {
    await main();
  } catch (error) {
    process.stderr.write(`${error.stack ?? error.message}\n`);
    process.exitCode = 1;
  }
}
