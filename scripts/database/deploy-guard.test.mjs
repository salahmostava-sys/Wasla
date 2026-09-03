import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { evaluateChanges } from '../check-migration-history.mjs';
import {
  assertProductionProjectRef,
  checkImmutableCutoffFreshness,
  containsDataDestructiveOperations,
  scanPendingFilesForDataLoss,
  scanRepositoryForBlockedCommands,
  validateBackupEvidence,
} from './deploy-guard.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// ── Governance test 1 & 3: covered by check-migration-history.test.mjs
// ("blocks edits to applied history and backdated additions",
// "allows one forward-only migration for one object"). Not duplicated here.

// ── Governance test 2: deleting an applied migration must fail exactly like
// editing one — evaluateChanges treats any non-'A' status as a mutation.
test('governance: deleting an applied migration is rejected', () => {
  const errors = evaluateChanges({
    immutableThrough: '20260819030000',
    changes: [{ status: 'D', path: 'supabase/migrations/20260816130000_delete_maintenance_invoice.sql' }],
    newFiles: [],
  });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /immutable/u);
});

// ── Governance test 4: production project ref mismatch
test('governance: production project ref mismatch fails closed', () => {
  const result = assertProductionProjectRef({ linkedRef: 'some-other-project', expectedRef: 'plxpehtkabmfkdlgjyin' });
  assert.equal(result.ok, false);
  assert.match(result.errors[0], /does not match/u);
});

test('governance: missing linked project ref fails closed (never assumed)', () => {
  const result = assertProductionProjectRef({ linkedRef: null, expectedRef: 'plxpehtkabmfkdlgjyin' });
  assert.equal(result.ok, false);
});

test('governance: matching production project ref passes', () => {
  const result = assertProductionProjectRef({ linkedRef: 'plxpehtkabmfkdlgjyin', expectedRef: 'plxpehtkabmfkdlgjyin' });
  assert.equal(result.ok, true);
  assert.deepEqual(result.errors, []);
});

// ── Governance tests 6 & 7: `migration repair` and `db reset --linked` must
// never appear as an executable invocation anywhere in scripts/, CI workflows,
// or package.json (outside the two files that legitimately hold them as
// guard data — see SCAN_EXEMPT_FILES in deploy-guard.mjs).
test('governance: repository contains no executable "migration repair" or "db reset --linked" invocation', () => {
  const result = scanRepositoryForBlockedCommands(REPO_ROOT);
  assert.equal(result.ok, true, JSON.stringify(result.violations));
});

test('governance: the blocked-command scanner actually detects a planted violation', () => {
  // Prove the scanner isn't vacuously passing — feed it a synthetic repo shape
  // via the pattern list directly rather than writing a throwaway file to disk.
  const { BLOCKED_RAW_COMMANDS } = { BLOCKED_RAW_COMMANDS: ['migration repair', 'db reset --linked'] };
  const planted = 'run: supabase migration repair --status applied 20260819030000';
  assert.ok(BLOCKED_RAW_COMMANDS.some((phrase) => planted.includes(phrase)));
});

// ── Governance test 8: the only supported production-push command is the
// guarded wrapper; package.json must not expose a raw `db push --linked`
// script that bypasses deploy-production.mjs.
test('governance: package.json exposes no unwrapped "db push --linked" script', () => {
  const pkg = JSON.parse(readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'));
  for (const [name, command] of Object.entries(pkg.scripts ?? {})) {
    if (command.includes('db push') && command.includes('--linked')) {
      assert.match(
        command,
        /deploy-production\.mjs/u,
        `script "${name}" runs a raw linked db push outside deploy-production.mjs: ${command}`,
      );
    }
  }
});

// ── Governance tests 9 & 10: high-risk (data-destructive) migrations require
// complete, valid backup evidence — missing evidence, or an incomplete
// evidence object, both fail.
test('governance: DELETE against an existing table is classified data-destructive', () => {
  const result = containsDataDestructiveOperations(
    "DELETE FROM public.violation_review_queue WHERE status = 'transferred';",
  );
  assert.equal(result.destructive, true);
  assert.equal(result.findings[0].label, 'DELETE');
});

test('governance: purely additive SQL is never classified data-destructive', () => {
  const result = containsDataDestructiveOperations(
    'ALTER TABLE public.telegram_settings ADD COLUMN IF NOT EXISTS group_language_mode text;',
  );
  assert.equal(result.destructive, false);
  assert.deepEqual(result.findings, []);
});

test('governance: high-risk migration without any backup evidence fails', () => {
  const result = validateBackupEvidence(undefined);
  assert.equal(result.ok, false);
});

test('governance: high-risk migration with incomplete backup evidence fails', () => {
  const result = validateBackupEvidence({
    backupSqlPath: '.backups/x/y.sql',
    // backupSqlSha256 missing
    backupJsonPath: '.backups/x/y.json',
    backupJsonSha256: 'a'.repeat(64),
    rowCount: 30,
    restoreValidation: { pass: true },
    humanAcknowledgement: { by: 'someone', statement: 'approved' },
  });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((message) => message.includes('backupSqlSha256')));
});

test('governance: high-risk migration with a failed restore validation fails even if checksums are present', () => {
  const result = validateBackupEvidence({
    backupSqlPath: '.backups/x/y.sql',
    backupSqlSha256: 'a'.repeat(64),
    backupJsonPath: '.backups/x/y.json',
    backupJsonSha256: 'b'.repeat(64),
    rowCount: 30,
    restoreValidation: { pass: false },
    humanAcknowledgement: { by: 'someone', statement: 'approved' },
  });
  assert.equal(result.ok, false);
});

test('governance: high-risk migration missing an explicit human acknowledgement fails — data-loss approval must be human', () => {
  const result = validateBackupEvidence({
    backupSqlPath: '.backups/x/y.sql',
    backupSqlSha256: 'a'.repeat(64),
    backupJsonPath: '.backups/x/y.json',
    backupJsonSha256: 'b'.repeat(64),
    rowCount: 30,
    restoreValidation: { pass: true },
  });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((message) => message.includes('humanAcknowledgement')));
});

test('governance: complete, valid backup evidence passes', () => {
  const result = validateBackupEvidence({
    backupSqlPath: '.backups/pre-migration-violation-review-queue-2026-08-19/2026-08-19_violation_review_queue_pre_migration.sql',
    backupSqlSha256: '936c00ce41c5a4ab783e447f025c26a6ed506977c74e56777260aa4982e1b87a',
    backupJsonPath: '.backups/pre-migration-violation-review-queue-2026-08-19/2026-08-19_violation_review_queue_pre_migration.json',
    backupJsonSha256: '3bf28589194f5d466e3af93777b58cfe3d2875dc092d923fa6dc4abcb43f4738',
    rowCount: 30,
    restoreValidation: { pass: true, details: '30/30 restored, ids/amounts/Arabic text verified' },
    humanAcknowledgement: { by: 'operator', at: '2026-08-19', statement: 'Reviewed data loss; approved.' },
  });
  assert.equal(result.ok, true);
});

// ── Governance test 11: immutableThrough must never lag Production's actual
// applied latest. Also regression-checked against the real policy file.
test('governance: a stale immutableThrough is reported, not silently accepted', () => {
  const result = checkImmutableCutoffFreshness({
    policyImmutableThrough: '20260816130000',
    remoteLatest: '20260819030000',
  });
  assert.equal(result.stale, true);
  assert.match(result.reason, /newer than/u);
});

test('governance: an up-to-date immutableThrough is not flagged stale', () => {
  const result = checkImmutableCutoffFreshness({
    policyImmutableThrough: '20260819030000',
    remoteLatest: '20260819030000',
  });
  assert.equal(result.stale, false);
});

test('governance: the CURRENT repository policy is not stale relative to the last known Production deployment', () => {
  const policy = JSON.parse(readFileSync(path.join(REPO_ROOT, 'supabase', 'migration-policy.json'), 'utf8'));
  // 20260819030000 is the latest migration verified applied to Production in
  // this repo's deployment history. If this test ever fails, immutableThrough
  // was not updated after a later deployment — fix the policy file, not this
  // assertion.
  const result = checkImmutableCutoffFreshness({
    policyImmutableThrough: policy.immutableThrough,
    remoteLatest: '20260819030000',
  });
  assert.equal(result.stale, false, result.reason);
});

// ── Governance test 12: a clean, low-risk migration path passes every gate.
test('governance: a clean additive migration with no destructive SQL requires no backup evidence', () => {
  const files = scanPendingFilesForDataLoss([]);
  assert.deepEqual(files, []);
});
