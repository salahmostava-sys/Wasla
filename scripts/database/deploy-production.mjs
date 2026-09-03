#!/usr/bin/env node

// The single supported path to a Production `supabase db push --linked`.
//
// No other script, CI workflow, or documented workflow in this repository may
// run an unwrapped `supabase db push --linked` against the linked project —
// see scanRepositoryForBlockedCommands in deploy-guard.mjs, which fails a
// governance test if one appears anywhere else.
//
// This script performs every check `npm run db:prepush` already performs
// (by calling it directly — never duplicated) and then adds the properties
// a dry-run gate cannot: project-ref pinning at the moment of the real push,
// mandatory backup evidence for data-destructive migrations, an explicit
// human acknowledgement immediately before the push, the push itself, and
// post-push history verification.
//
// It NEVER runs `supabase migration repair` or `supabase db reset --linked`,
// and it never retries or self-repairs a failed push — a failure here means
// stop and get a human to look at Production, not try again automatically.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

import { loadPolicy } from '../baseline/bootstrap-fresh-db.mjs';
import { runPrepushGate } from './prepush-gate.mjs';
import {
  assertProductionProjectRef,
  checkImmutableCutoffFreshness,
  scanPendingFilesForDataLoss,
  validateBackupEvidence,
} from './deploy-guard.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SUPABASE_BIN =
  process.platform === 'win32'
    ? path.join(process.env.APPDATA ?? '', 'npm', 'supabase.cmd')
    : 'supabase';

function sha256(filePath) {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex');
}

function fail(report, message) {
  report.failures.push(message);
}

function runSupabase(args) {
  const result = spawnSync(SUPABASE_BIN, args, { cwd: REPO_ROOT, encoding: 'utf8', stdio: 'pipe' });
  return {
    ok: result.status === 0,
    output: `${result.stdout ?? ''}${result.stderr ?? ''}`.trim(),
  };
}

async function main() {
  const report = { failures: [], steps: {} };
  const policy = loadPolicy(REPO_ROOT);

  // Steps 1–7, 11–13: everything db:prepush already verifies. Never
  // duplicated — this is the one and only place that gate's result is
  // consumed to decide whether a push may proceed.
  const gate = await runPrepushGate();
  report.steps.prepushGate = { pass: gate.exitCode === 0, recommendation: gate.report.recommendation };
  if (gate.exitCode !== 0) {
    fail(report, 'npm run db:prepush did not pass. Resolve its failures before deploying.');
    printReportAndExit(report);
    return;
  }

  // Step 3 (again, at the moment of the real push — the gate already checked
  // this too, but re-asserting here means this file alone is sufficient proof
  // the push target was pinned).
  const refCheck = assertProductionProjectRef({
    linkedRef: gate.report.linked.ref,
    expectedRef: policy.productionProjectRef,
  });
  report.steps.productionProjectRef = refCheck;
  if (!refCheck.ok) {
    report.failures.push(...refCheck.errors);
    printReportAndExit(report);
    return;
  }

  // Step 9 (A9): the policy itself must not already be stale before we trust
  // its immutability guarantees for this deployment.
  const staleness = checkImmutableCutoffFreshness({
    policyImmutableThrough: policy.immutableThrough,
    remoteLatest: gate.report.remote.latest,
  });
  report.steps.immutableCutoffFreshness = staleness;
  if (staleness.stale) {
    fail(report, staleness.reason);
    printReportAndExit(report);
    return;
  }

  const pendingFiles = gate.report.pending.files;
  report.steps.pendingMigrations = gate.report.pending.filenames;

  // Step 8: identify destructive SQL (DELETE/DROP/TRUNCATE/type-rewriting
  // ALTER) across the pending batch.
  const dataLossFiles = scanPendingFilesForDataLoss(pendingFiles);
  report.steps.dataLossFindings = dataLossFiles.map((item) => ({
    file: path.relative(REPO_ROOT, item.file),
    findings: item.findings,
  }));

  // Step 9/10: HIGH overall risk (per db:prepush's general scanner) always
  // requires an explicit human acknowledgement; data-destructive findings
  // additionally require verified backup evidence — verified against the
  // actual files on disk, not just trusted from the evidence JSON.
  if (gate.report.risk.level === 'HIGH') {
    if (process.env.DEPLOY_HIGH_RISK_ACK !== 'ACKNOWLEDGED') {
      fail(
        report,
        'Pending migrations are HIGH risk. Set DEPLOY_HIGH_RISK_ACK=ACKNOWLEDGED only after a human has reviewed scripts/database/README.md risk findings above.',
      );
    }
    report.steps.highRiskAcknowledged = process.env.DEPLOY_HIGH_RISK_ACK === 'ACKNOWLEDGED';
  }

  if (dataLossFiles.length > 0) {
    const evidencePath = process.env.BACKUP_EVIDENCE_PATH;
    if (!evidencePath) {
      fail(
        report,
        `Data-destructive SQL found in: ${dataLossFiles.map((f) => path.relative(REPO_ROOT, f.file)).join(', ')}. ` +
          'Set BACKUP_EVIDENCE_PATH to a JSON file documenting the backup before deploying — see DATABASE_CHANGE_POLICY.md.',
      );
    } else {
      let evidence;
      try {
        evidence = JSON.parse(readFileSync(evidencePath, 'utf8'));
      } catch (error) {
        fail(report, `Could not read/parse BACKUP_EVIDENCE_PATH (${evidencePath}): ${error.message}`);
      }
      if (evidence) {
        const shapeCheck = validateBackupEvidence(evidence);
        if (!shapeCheck.ok) {
          report.failures.push(...shapeCheck.errors);
        } else {
          // Recompute — never trust the evidence file's self-reported hash.
          const actualSqlSha = sha256(path.join(REPO_ROOT, evidence.backupSqlPath));
          const actualJsonSha = sha256(path.join(REPO_ROOT, evidence.backupJsonPath));
          if (actualSqlSha !== evidence.backupSqlSha256) {
            fail(report, `Backup SQL file checksum does not match evidence: expected ${evidence.backupSqlSha256}, got ${actualSqlSha}`);
          }
          if (actualJsonSha !== evidence.backupJsonSha256) {
            fail(report, `Backup JSON file checksum does not match evidence: expected ${evidence.backupJsonSha256}, got ${actualJsonSha}`);
          }
        }
        report.steps.backupEvidence = evidence;
      }
    }
  }

  if (report.failures.length > 0) {
    printReportAndExit(report);
    return;
  }

  // Step 14: explicit human confirmation immediately before the push. Tied to
  // the verified ref so a stale approval for a different state cannot be
  // blindly reused.
  const expectedConfirmation = gate.report.linked.ref;
  if (process.env.DEPLOY_CONFIRM_REF !== expectedConfirmation) {
    fail(
      report,
      `Set DEPLOY_CONFIRM_REF="${expectedConfirmation}" to confirm you have reviewed everything above and approve deploying exactly these migrations to this exact Production project.`,
    );
    printReportAndExit(report);
    return;
  }

  // Step 15: the push. The only place in this repository this may happen.
  const push = runSupabase(['db', 'push', '--linked']);
  report.steps.push = push;
  if (!push.ok) {
    fail(report, `supabase db push --linked failed:\n${push.output}`);
    report.failures.push('STOPPING — never retrying a failed push automatically, never running migration repair.');
    printReportAndExit(report);
    return;
  }

  // Step 16: verify remote history now matches local for every previously
  // pending version.
  const postList = runSupabase(['migration', 'list', '--linked']);
  report.steps.postPushMigrationList = postList;
  if (postList.ok) {
    try {
      const parsed = JSON.parse(postList.output.slice(postList.output.indexOf('{')));
      const stillPending = (parsed.migrations ?? []).filter(
        (m) => gate.report.pending.filenames.some((f) => f.startsWith(m.local)) && !m.remote,
      );
      report.steps.stillPendingAfterPush = stillPending;
      if (stillPending.length > 0) {
        fail(report, `Migrations still show as pending after push: ${stillPending.map((m) => m.local).join(', ')}`);
      }
    } catch (error) {
      fail(report, `Could not parse post-push migration list: ${error.message}`);
    }
  } else {
    fail(report, `Post-push migration list check failed: ${postList.output}`);
  }

  // Step 17 (generic): schema/RLS/storage business-logic verification for the
  // SPECIFIC objects a migration batch introduces is necessarily deployment-
  // specific and is not re-derived here — see the deployment's own report for
  // the read-only verification queries run for T1/T3. This script only proves
  // history now matches; a human (or an agent under human direction) should
  // still run targeted read-only schema checks for what THIS batch changed.

  printReportAndExit(report);
}

function printReportAndExit(report) {
  const ok = report.failures.length === 0;
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  process.stdout.write(ok ? '\nDEPLOYMENT GATE: PASS\n' : '\nDEPLOYMENT GATE: FAIL — STOPPED. No migration repair, no retry, no manual mutation.\n');
  process.exitCode = ok ? 0 : 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    process.stderr.write(`${error.stack ?? error.message}\n`);
    process.exitCode = 1;
  });
}
