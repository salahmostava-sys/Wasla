import assert from 'node:assert/strict';
import test from 'node:test';
import { scanSqlRisk } from './prepush-sql-risk.mjs';

import {
  RECOVERY_MODES,
  classifyRestoreErrors,
  determineRecoveryMode,
  validateSchemaOnlyEvidence,
} from './schema-only-recovery.mjs';

const BATCH = {
  versions: ['20260821142623'],
  digest: 'a'.repeat(64),
  files: [{
    version: '20260821142623',
    filename: '20260821142623_telegram_t4_control_center.sql',
    contentDigest: 'b'.repeat(64),
  }],
};

const POLICY = {
  productionProjectRef: 'plxpehtkabmfkdlgjyin',
  immutableThrough: '20260819030000',
};

const BASELINE = 'c'.repeat(64);

const REVIEWED_CONFLICT = {
  classification: 'APPROVED_PENDING_MIGRATION_CONFLICT',
  section: 'routines', id: 'private|check_access()', kind: 'field', field: 'routine_body',
  local_fingerprint: '1'.repeat(64), remote_fingerprint: '2'.repeat(64),
  historicalBoundaryFingerprint: '3'.repeat(64),
  actualBeforeFingerprint: '2'.repeat(64), futureAfterFingerprint: '1'.repeat(64),
  projectRef: POLICY.productionProjectRef, immutableThrough: POLICY.immutableThrough,
  targetMigration: BATCH.files[0].filename, targetMigrationContentDigest: BATCH.files[0].contentDigest,
  batchDigest: BATCH.digest,
};

function validEvidence(overrides = {}) {
  return {
    schemaVersion: 2,
    recoveryMode: RECOVERY_MODES.HIGH_RISK_SCHEMA_ONLY,
    projectRef: POLICY.productionProjectRef,
    batchDigest: BATCH.digest,
    pendingMigrationVersions: BATCH.versions,
    migrationFiles: [{ ...BATCH.files[0] }],
    immutableThrough: POLICY.immutableThrough,
    baselineFingerprint: BASELINE,
    backup: {
      sourcePath: '.backups/source',
      sourceProjectRef: POLICY.productionProjectRef,
      sourceMatch: true,
      capturedAt: '2026-08-13T10:25:43.000Z',
      artifacts: [
        { path: '.backups/source/schema.sql', sha256: 'd'.repeat(64) },
        { path: '.backups/source/data.sql', sha256: 'e'.repeat(64) },
      ],
      applicationRestoreInputs: {
        schemaPath: '.backups/source/schema.sql',
        dataPath: '.backups/source/data.sql',
      },
    },
    affectedRelationsCount: 0,
    destructiveAnalysis: { destructive: false, dataMutating: false, findings: [] },
    applicationRestore: {
      status: 'passed',
      coreSchema: true,
      businessData: true,
      unknownErrors: 0,
      applicationFailures: 0,
    },
    managedGaps: [{ classification: 'SUPABASE_MANAGED_EXPECTED_GAP', schema: 'auth' }],
    isolatedReplay: { status: 'passed', migrationVersion: '20260821142623' },
    migrationAudit: { status: 'passed' },
    t4Conflicts: 0,
    operatorApproval: {
      status: 'APPROVED',
      by: 'operator',
      at: '2026-08-24T00:00:00Z',
      statement: 'Approved for the exact reviewed recovery batch.',
    },
    ...overrides,
  };
}

test('schema-only mode is selected only for HIGH, non-mutating, relation-free batches', () => {
  const mode = determineRecoveryMode({
    riskLevel: 'HIGH',
    affectedRelations: [],
    dataLossFindings: [],
    destructiveFindings: [],
    riskFindings: [{ label: 'GRANT' }],
  });
  assert.equal(mode.mode, RECOVERY_MODES.HIGH_RISK_SCHEMA_ONLY);
});

test('security-definer definitions from the SQL classifier qualify for reviewed schema-only recovery', () => {
  const risk = scanSqlRisk(`CREATE OR REPLACE FUNCTION private.guard()
    RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path = ''
    AS $$ SELECT true $$;`);
  assert.equal(risk.overall, 'HIGH');
  assert.ok(risk.findings.some(finding => finding.label === 'SECURITY DEFINER FUNCTION'));
  const input = { riskLevel: risk.overall, riskFindings: risk.findings };
  assert.equal(determineRecoveryMode(input).mode, RECOVERY_MODES.HIGH_RISK_SCHEMA_ONLY);
  for (const blocker of [
    { affectedRelations: ['public.orders'] },
    { dataLossFindings: [{ label: 'DELETE' }] },
    { destructiveFindings: [{ label: 'DROP TABLE' }] },
    { riskFindings: [...risk.findings, { label: 'DISABLE ROW LEVEL SECURITY' }] },
  ]) {
    assert.equal(determineRecoveryMode({ ...input, ...blocker }).allowed, false);
  }
});

test('HIGH UPDATE remains data-mutating and is blocked from schema-only mode', () => {
  const mode = determineRecoveryMode({
    riskLevel: 'HIGH',
    affectedRelations: ['public.employees'],
    dataLossFindings: [{ label: 'UPDATE' }],
    destructiveFindings: [{ label: 'UPDATE' }],
  });
  assert.equal(mode.mode, RECOVERY_MODES.DATA_MUTATING_OR_DESTRUCTIVE);
  assert.equal(mode.allowed, false);
});

test('HIGH DELETE remains blocked', () => {
  const mode = determineRecoveryMode({
    riskLevel: 'HIGH',
    affectedRelations: ['public.orders'],
    dataLossFindings: [{ label: 'DELETE' }],
    destructiveFindings: [{ label: 'DELETE' }],
  });
  assert.equal(mode.allowed, false);
});

test('HIGH destructive ALTER remains blocked', () => {
  const mode = determineRecoveryMode({
    riskLevel: 'HIGH',
    affectedRelations: [],
    dataLossFindings: [{ label: 'ALTER COLUMN TYPE' }],
    destructiveFindings: [{ label: 'ALTER COLUMN TYPE' }],
  });
  assert.equal(mode.allowed, false);
});

test('schema-only mode rejects an unexpected affected relation', () => {
  const mode = determineRecoveryMode({
    riskLevel: 'HIGH',
    affectedRelations: ['public.orders'],
    dataLossFindings: [],
    destructiveFindings: [],
  });
  assert.equal(mode.mode, RECOVERY_MODES.DATA_MUTATING_OR_DESTRUCTIVE);
  assert.equal(mode.allowed, false);
});

test('data-loss findings always block schema-only mode', () => {
  const mode = determineRecoveryMode({
    riskLevel: 'HIGH',
    affectedRelations: [],
    dataLossFindings: [{ label: 'DROP TABLE' }],
    destructiveFindings: [],
  });
  assert.equal(mode.allowed, false);
});

test('restore errors classify auth/storage gaps without swallowing unknown failures', () => {
  const result = classifyRestoreErrors([
    { phase: 'data', schema: 'auth', relation: 'sessions', message: 'missing relation' },
    { phase: 'data', schema: 'storage', relation: 'objects', message: 'missing relation' },
    { phase: 'data', schema: 'public', relation: 'employees', message: 'copy failed' },
    { phase: 'schema', schema: 'mystery', relation: null, message: 'syntax error' },
  ]);
  assert.equal(result.managedGaps.length, 2);
  assert.equal(result.applicationFailures.length, 1);
  assert.equal(result.unknownFailures.length, 1);
});

test('application-owned restore failure blocks evidence', () => {
  const result = validateSchemaOnlyEvidence({
    evidence: validEvidence({ applicationRestore: { status: 'failed', coreSchema: false, businessData: false, unknownErrors: 0, applicationFailures: 1 } }),
    expectedBatch: BATCH,
    expectedProjectRef: POLICY.productionProjectRef,
    expectedImmutableThrough: POLICY.immutableThrough,
    expectedBaselineFingerprint: BASELINE,
    requireOperatorApproval: true,
  });
  assert.equal(result.ok, false);
  assert.match(result.errors.join('\n'), /application-owned restore/iu);
});

test('expected managed gaps allow schema-only evidence', () => {
  const result = validateSchemaOnlyEvidence({
    evidence: validEvidence(),
    expectedBatch: BATCH,
    expectedProjectRef: POLICY.productionProjectRef,
    expectedImmutableThrough: POLICY.immutableThrough,
    expectedBaselineFingerprint: BASELINE,
    requireOperatorApproval: true,
  });
  assert.equal(result.ok, true, result.errors.join('\n'));
});

test('unknown restore failures block schema-only evidence', () => {
  const result = validateSchemaOnlyEvidence({
    evidence: validEvidence({ applicationRestore: { status: 'passed', coreSchema: true, businessData: true, unknownErrors: 1, applicationFailures: 0 } }),
    expectedBatch: BATCH,
    expectedProjectRef: POLICY.productionProjectRef,
    expectedImmutableThrough: POLICY.immutableThrough,
    expectedBaselineFingerprint: BASELINE,
    requireOperatorApproval: true,
  });
  assert.equal(result.ok, false);
  assert.match(result.errors.join('\n'), /unknown restore/iu);
});

for (const [field, expected] of [
  ['projectRef', 'wrong-project'],
  ['batchDigest', 'e'.repeat(64)],
  ['baselineFingerprint', 'f'.repeat(64)],
]) {
  test(`schema-only evidence rejects ${field} mismatch`, () => {
    const result = validateSchemaOnlyEvidence({
      evidence: validEvidence({ [field]: expected }),
      expectedBatch: BATCH,
      expectedProjectRef: POLICY.productionProjectRef,
      expectedImmutableThrough: POLICY.immutableThrough,
      expectedBaselineFingerprint: BASELINE,
      requireOperatorApproval: true,
    });
    assert.equal(result.ok, false);
  });
}

test('schema-only evidence rejects missing operator approval', () => {
  const result = validateSchemaOnlyEvidence({
    evidence: validEvidence({ operatorApproval: { status: 'PENDING' } }),
    expectedBatch: BATCH,
    expectedProjectRef: POLICY.productionProjectRef,
    expectedImmutableThrough: POLICY.immutableThrough,
    expectedBaselineFingerprint: BASELINE,
    requireOperatorApproval: true,
  });
  assert.equal(result.ok, false);
  assert.match(result.errors.join('\n'), /operator approval/iu);
});

test('schema-only candidate may remain pending before operator approval', () => {
  const result = validateSchemaOnlyEvidence({
    evidence: validEvidence({ operatorApproval: { status: 'PENDING' } }),
    expectedBatch: BATCH,
    expectedProjectRef: POLICY.productionProjectRef,
    expectedImmutableThrough: POLICY.immutableThrough,
    expectedBaselineFingerprint: BASELINE,
    requireOperatorApproval: false,
  });
  assert.equal(result.ok, true, result.errors.join('\n'));
});

test('schema-only evidence rejects migration hash mismatch', () => {
  const evidence = validEvidence({
    migrationFiles: [{ ...BATCH.files[0], contentDigest: 'f'.repeat(64) }],
  });
  const result = validateSchemaOnlyEvidence({
    evidence,
    expectedBatch: BATCH,
    expectedProjectRef: POLICY.productionProjectRef,
    expectedImmutableThrough: POLICY.immutableThrough,
    expectedBaselineFingerprint: BASELINE,
  });
  assert.equal(result.ok, false);
  assert.match(result.errors.join('\n'), /migration file hash/iu);
});

test('schema-only evidence rejects backup hash mismatch', () => {
  const result = validateSchemaOnlyEvidence({
    evidence: validEvidence(),
    expectedBatch: BATCH,
    expectedProjectRef: POLICY.productionProjectRef,
    expectedImmutableThrough: POLICY.immutableThrough,
    expectedBaselineFingerprint: BASELINE,
    readArtifact: () => '0'.repeat(64),
  });
  assert.equal(result.ok, false);
  assert.match(result.errors.join('\n'), /backup artifact hash mismatch/iu);
});

test('schema-only mode rejects a non-schema risk even when relation analysis is empty', () => {
  const result = determineRecoveryMode({
    riskLevel: 'HIGH',
    affectedRelations: [],
    dataLossFindings: [],
    destructiveFindings: [],
    riskFindings: [{ label: 'UPDATE' }],
  });
  assert.equal(result.allowed, false);
  assert.equal(result.mode, RECOVERY_MODES.DATA_MUTATING_OR_DESTRUCTIVE);
});

test('schema-only evidence rejects a public error relabeled as a managed gap', () => {
  const result = validateSchemaOnlyEvidence({
    evidence: validEvidence({
      managedGaps: [{ classification: 'SUPABASE_MANAGED_EXPECTED_GAP', schema: 'public', relation: 'employees' }],
    }),
    expectedBatch: BATCH,
    expectedProjectRef: POLICY.productionProjectRef,
    expectedImmutableThrough: POLICY.immutableThrough,
    expectedBaselineFingerprint: BASELINE,
  });
  assert.equal(result.ok, false);
  assert.match(result.errors.join('\n'), /unapproved managed gap/iu);
});

test('reviewed conflicts are accepted only with fresh exact gate approval context', () => {
  const evidence = validEvidence({ t4Conflicts: 1, pendingConflicts: 1, unapprovedPendingConflicts: 0, approvedPendingConflicts: [{ ...REVIEWED_CONFLICT }] });
  const context = { evidence, expectedBatch: BATCH, expectedProjectRef: POLICY.productionProjectRef, expectedImmutableThrough: POLICY.immutableThrough, expectedBaselineFingerprint: BASELINE };
  assert.equal(validateSchemaOnlyEvidence(context).ok, false);
  const reviewed = { ...context, expectedApprovedPendingConflicts: [REVIEWED_CONFLICT] };
  assert.equal(validateSchemaOnlyEvidence(reviewed).ok, true);
  for (const field of ['actualBeforeFingerprint', 'futureAfterFingerprint', 'batchDigest', 'targetMigrationContentDigest', 'targetMigration']) {
    const changed = { ...evidence, approvedPendingConflicts: [{ ...REVIEWED_CONFLICT, [field]: 'changed' }] };
    assert.equal(validateSchemaOnlyEvidence({ ...reviewed, evidence: changed }).ok, false, field);
  }
  assert.equal(validateSchemaOnlyEvidence({ ...reviewed, evidence: { ...evidence, unapprovedPendingConflicts: 1 } }).ok, false);
  assert.equal(validateSchemaOnlyEvidence({ ...reviewed, evidence: { ...evidence, pendingConflicts: 2 } }).ok, false);
  assert.equal(validateSchemaOnlyEvidence({ ...reviewed, evidence: { ...evidence, approvedPendingConflicts: [] } }).ok, false);
  assert.equal(validateSchemaOnlyEvidence({ ...reviewed, evidence: { ...evidence, approvedPendingConflicts: [REVIEWED_CONFLICT, REVIEWED_CONFLICT] } }).ok, false);
});
