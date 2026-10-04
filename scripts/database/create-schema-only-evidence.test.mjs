import { strict as assert } from 'node:assert';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { canonicalizeDriftDifference } from './drift-baseline.mjs';

import {
  buildSchemaOnlyEvidence,
  collectBackupArtifacts,
  validateCurrentGate,
} from './create-schema-only-evidence.mjs';

function makeFixture() {
  const root = mkdtempSync(path.join(os.tmpdir(), 'wasla-schema-evidence-'));
  const backupDir = path.join(root, '.backups', 'run');
  const migrationDir = path.join(root, 'supabase', 'migrations');
  mkdirSync(backupDir, { recursive: true });
  mkdirSync(migrationDir, { recursive: true });
  writeFileSync(path.join(backupDir, 'schema.sql'), 'CREATE TABLE public.items(id integer);\n');
  writeFileSync(path.join(backupDir, 'data.sql'), 'COPY public.items (id) FROM stdin;\n1\n\\.\n');
  writeFileSync(path.join(backupDir, 'roles.sql'), '-- roles only\n');
  writeFileSync(path.join(migrationDir, '20270101000000_dynamic_acl.sql'), 'BEGIN;\nGRANT SELECT ON public.items TO service_role;\nCOMMIT;\n');
  return { root, backupDir, migrationDir };
}

function gateFor(fixture) {
  const migrationPath = path.join(fixture.migrationDir, '20270101000000_dynamic_acl.sql');
  return {
    exitCode: 0,
    report: {
      linked: { ref: 'project-current', verified: true, name: 'Current' },
      pending: { filenames: [path.basename(migrationPath)], files: [migrationPath] },
      risk: { level: 'HIGH', findings: [{ label: 'GRANT', filename: path.basename(migrationPath), statementIndex: 2 }] },
      migrationImmutability: { pass: true },
      migrationHistory: { pass: true, raw: '20270101000000 | 20270101000000_dynamic_acl.sql | remote' },
      dryRun: { pass: true },
      drift: {
        baseline: { status: 'MATCH' },
        newMaterialCount: 0,
        unknown: [],
        pendingConflicts: [],
        expectedPending: [],
        baselineDifferences: [],
        appliedState: [],
      },
      localReplay: { pass: true, pgTapPassed: 1, forwardMigrationVersions: [] },
      remote: { latest: '20261231235959' },
    },
  };
}

test('collects current backup artifacts and computes hashes without exposing contents', () => {
  const fixture = makeFixture();
  try {
    const result = collectBackupArtifacts({
      repoRoot: fixture.root,
      manifest: {
        sourceProjectRef: 'project-current',
        sourceVerification: 'supabase db dump --linked',
        capturedAt: '2027-01-01T00:00:00.000Z',
        artifacts: [
          { path: '.backups/run/schema.sql' },
          { path: '.backups/run/data.sql' },
          { path: '.backups/run/roles.sql' },
        ],
      },
    });
    assert.deepEqual(result.artifacts.map((artifact) => artifact.path), [
      '.backups/run/schema.sql',
      '.backups/run/data.sql',
      '.backups/run/roles.sql',
    ]);
    assert.match(result.artifacts[0].sha256, /^[a-f0-9]{64}$/u);
    assert.equal(result.sourceProjectRef, 'project-current');
  } finally {
    rmSync(fixture.root, { recursive: true, force: true });
  }
});

test('builds schema-only evidence from the current gate batch, not T4 constants', () => {
  const fixture = makeFixture();
  try {
    const gate = gateFor(fixture);
    const batch = {
      versions: ['20270101000000'],
      digest: 'b'.repeat(64),
      files: [{
        version: '20270101000000',
        filename: '20270101000000_dynamic_acl.sql',
        path: 'supabase/migrations/20270101000000_dynamic_acl.sql',
        contentDigest: 'a'.repeat(64),
      }],
    };
    const evidence = buildSchemaOnlyEvidence({
      policy: {
        productionProjectRef: 'project-current',
        immutableThrough: '20261231235959',
        approvedHistoricalDriftBaseline: 'supabase/baseline/current.json',
      },
      baselineFingerprint: 'c'.repeat(64),
      gate,
      batch,
      backup: {
        sourceProjectRef: 'project-current',
        sourceMatch: true,
        sourceVerification: 'supabase db dump --linked',
        capturedAt: '2027-01-01T00:00:00.000Z',
        artifacts: [
          { path: '.backups/run/schema.sql', sha256: '1'.repeat(64), sizeBytes: 1 },
          { path: '.backups/run/data.sql', sha256: '2'.repeat(64), sizeBytes: 1 },
        ],
        applicationRestoreInputs: {
          schemaPath: '.backups/run/schema.sql',
          dataPath: '.backups/run/data.sql',
        },
      },
      headSha: 'd'.repeat(40),
      migrationAudit: { status: 'passed' },
      restore: { managedGaps: [{ classification: 'SUPABASE_MANAGED_EXPECTED_GAP', schema: 'auth', relation: 'sessions', kind: 'RELATION_MISSING' }] },
    });
    assert.equal(evidence.schemaVersion, 2);
    assert.equal(evidence.recoveryMode, 'high_risk_schema_only');
    assert.deepEqual(evidence.pendingMigrationVersions, ['20270101000000']);
    assert.equal(evidence.batchDigest, 'b'.repeat(64));
    assert.equal(evidence.immutableThrough, '20261231235959');
    assert.equal(evidence.currentHead, 'd'.repeat(40));
    assert.equal(evidence.operatorApproval.status, 'PENDING');
    assert.equal(evidence.t4Conflicts, 0);
    assert.equal(evidence.managedGaps.length, 1);
    assert.equal(evidence.managedGaps[0].schema, 'auth');
  } finally {
    rmSync(fixture.root, { recursive: true, force: true });
  }
});

test('rejects current gate evidence when drift or pending conflicts are not clean', () => {
  const fixture = makeFixture();
  try {
    const gate = gateFor(fixture);
    gate.report.drift.newMaterialCount = 1;
    assert.throws(() => validateCurrentGate(gate), /new material drift/iu);
    gate.report.drift.newMaterialCount = 0;
    gate.report.drift.pendingConflicts = [{ section: 'grants', id: 'public|items' }];
    assert.throws(() => validateCurrentGate(gate), /pending migration conflicts/iu);
  } finally {
    rmSync(fixture.root, { recursive: true, force: true });
  }
});

test('accepts only the complete gate-reviewed conflict partition', () => {
  const fixture = makeFixture();
  try {
    const gate = gateFor(fixture);
    const conflict = { section: 'routines', id: 'private|check_access()', kind: 'field', field: 'routine_body', local: 'guarded', remote: 'original' };
    gate.report.drift.pendingConflicts = [conflict];
    gate.report.drift.approvedPendingConflicts = [{ ...canonicalizeDriftDifference(conflict), classification: 'APPROVED_PENDING_MIGRATION_CONFLICT' }];
    gate.report.drift.unapprovedPendingConflicts = [];
    assert.doesNotThrow(() => validateCurrentGate(gate));
    gate.report.drift.approvedPendingConflicts[0].remote_fingerprint = 'f'.repeat(64);
    assert.throws(() => validateCurrentGate(gate), /pending migration conflicts/iu);
    gate.report.drift.approvedPendingConflicts = [];
    assert.throws(() => validateCurrentGate(gate), /pending migration conflicts/iu);
  } finally {
    rmSync(fixture.root, { recursive: true, force: true });
  }
});
