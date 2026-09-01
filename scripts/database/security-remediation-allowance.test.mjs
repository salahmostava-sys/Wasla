import assert from 'node:assert/strict';
import test from 'node:test';

import { summarizeDriftDifferences } from './drift-baseline.mjs';
import {
  APPROVED_SECURITY_REMEDIATION,
  classifySecurityRemediationAllowance,
} from './security-remediation-allowance.mjs';
import { applyExactSecurityRemediationFailures } from './security-remediation-prepush.mjs';

const differences = [
  {
    section: 'relations',
    id: 'public|salary_records',
    kind: 'field',
    field: 'table_acl',
    local: ['authenticated=arwd'],
    remote: ['authenticated=arwdDxt'],
  },
  {
    section: 'relations',
    id: 'public|user_telegram_integrations',
    kind: 'remote-only',
    field: null,
    local: null,
    remote: { owner: 'postgres', acl: ['anon=arwdDxt'] },
  },
];
const summary = summarizeDriftDifferences(differences);
const batch = {
  versions: ['20260831055516', '20260831235117'],
  digest: 'c'.repeat(64),
  files: [
    {
      version: '20260831055516',
      filename: '20260831055516_harden_production_table_privileges.sql',
      contentDigest: 'a'.repeat(64),
    },
    {
      version: '20260831235117',
      filename: '20260831235117_remove_obsolete_user_telegram_integrations.sql',
      contentDigest: 'b'.repeat(64),
    },
  ],
};

function exactAllowance(overrides = {}) {
  return {
    classification: APPROVED_SECURITY_REMEDIATION,
    projectRef: 'plxpehtkabmfkdlgjyin',
    immutableThrough: '20260829151100',
    currentDriftCount: summary.count,
    currentDriftHash: summary.hash,
    batchFiles: batch.files.map(({ version, filename, contentDigest }) => ({
      version,
      filename,
      contentDigest,
    })),
    batchDigest: batch.digest,
    expiresAfterMigration: '20260831235117',
    requiredSqlTests: [
      'production_table_acl_hardening.test.sql',
      'user_telegram_integrations_absent.test.sql',
    ],
    reason: 'Exact reviewed remediation fixture.',
    ...overrides,
  };
}

function classify({ allowance = exactAllowance(), conflict = differences[0], ...overrides } = {}) {
  return classifySecurityRemediationAllowance({
    policy: { securityRemediationAllowances: [allowance] },
    projectRef: 'plxpehtkabmfkdlgjyin',
    immutableThrough: '20260829151100',
    pendingBatch: batch,
    currentDifferences: differences,
    conflicts: [conflict],
    ...overrides,
  });
}

test('exact security remediation allowance accepts only the pinned state and batch', () => {
  const result = classify();
  assert.equal(result.approved, true);
  assert.equal(result.classification, APPROVED_SECURITY_REMEDIATION);
  assert.equal(result.currentDriftCount, summary.count);
  assert.equal(result.currentDriftHash, summary.hash);
  assert.equal(result.batchDigest, batch.digest);
  assert.deepEqual(result.requiredSqlTests, exactAllowance().requiredSqlTests);
});

test('exact security remediation allowance accepts the reviewed state with zero pending conflicts', () => {
  const result = classify({ conflicts: [] });
  assert.equal(result.approved, true);
  assert.equal(result.conflictsCovered, true);
});

test('security remediation allowance fails closed when any release binding changes', () => {
  const cases = [
    ['project', {}, { projectRef: 'other-project' }],
    ['boundary', {}, { immutableThrough: '20260829151101' }],
    ['drift count', { currentDriftCount: summary.count + 1 }, {}],
    ['drift hash', { currentDriftHash: 'd'.repeat(64) }, {}],
    ['batch digest', { batchDigest: 'e'.repeat(64) }, {}],
    ['batch order', { batchFiles: [...batch.files].reverse() }, {}],
    ['migration digest', {
      batchFiles: batch.files.map((file, index) => index === 1
        ? { ...file, contentDigest: 'f'.repeat(64) }
        : file),
    }, {}],
    ['extra migration', {
      batchFiles: [...batch.files, {
        version: '20260831240000',
        filename: '20260831240000_extra.sql',
        contentDigest: 'f'.repeat(64),
      }],
    }, {}],
    ['expiry', { expiresAfterMigration: '20260831055516' }, {}],
    ['empty required tests', { requiredSqlTests: [] }, {}],
  ];

  for (const [label, allowanceChanges, callChanges] of cases) {
    const result = classify({ allowance: exactAllowance(allowanceChanges), ...callChanges });
    assert.equal(result.approved, false, `${label} must fail closed`);
  }
});

test('security remediation allowance rejects changed Production conflict evidence', () => {
  const result = classify({
    conflict: { ...differences[0], remote: ['authenticated=changed'] },
  });
  assert.equal(result.approved, false);
  assert.equal(result.conflictsCovered, false);
});

test('duplicate exact allowances fail closed as ambiguous', () => {
  const result = classifySecurityRemediationAllowance({
    policy: { securityRemediationAllowances: [exactAllowance(), exactAllowance()] },
    projectRef: 'plxpehtkabmfkdlgjyin',
    immutableThrough: '20260829151100',
    pendingBatch: batch,
    currentDifferences: differences,
    conflicts: [differences[0]],
  });
  assert.equal(result.approved, false);
  assert.match(result.reason, /Ambiguous/iu);
});

test('failure allowance removes only exact remediation blockers and preserves unrelated failures', () => {
  const gate = {
    exitCode: 1,
    report: {
      linked: { verified: true },
      pending: { filenames: ['one.sql', 'two.sql'] },
      reviewRequired: true,
      failures: [
        'T4 migration conflicts detected (7 unapproved); historical drift baselines cannot authorize conflicts.',
        'DRIFT BASELINE MISMATCH: exact reviewed vulnerable state.',
        'Application regression check: frontend tests failed',
      ],
      drift: { pendingConflicts: [differences[0]] },
      recommendation: 'DO NOT PUSH',
    },
  };

  const result = applyExactSecurityRemediationFailures({
    gate,
    allowance: { approved: true },
    replay: { pass: true },
    allowHighRisk: true,
  });

  assert.deepEqual(result.report.failures, ['Application regression check: frontend tests failed']);
  assert.equal(result.exitCode, 1);
  assert.equal(result.report.drift.securityRemediationSuppressedFailures.length, 2);
});

test('failure allowance can pass only when exact blockers are the sole failures and high risk is acknowledged by caller', () => {
  const gate = {
    exitCode: 1,
    report: {
      linked: { verified: true },
      pending: { filenames: ['one.sql', 'two.sql'] },
      reviewRequired: true,
      failures: [
        'T4 migration conflicts detected (7 unapproved); historical drift baselines cannot authorize conflicts.',
        'DRIFT BASELINE MISMATCH: exact reviewed vulnerable state.',
      ],
      drift: { pendingConflicts: [differences[0]] },
      recommendation: 'DO NOT PUSH',
    },
  };

  const result = applyExactSecurityRemediationFailures({
    gate,
    allowance: { approved: true },
    replay: { pass: true },
    allowHighRisk: true,
  });

  assert.deepEqual(result.report.failures, []);
  assert.equal(result.exitCode, 0);
  assert.equal(result.report.recommendation, 'HUMAN REVIEW REQUIRED');
});

test('failure allowance suppresses baseline mismatch without requiring a conflict blocker', () => {
  const gate = {
    exitCode: 1,
    report: {
      linked: { verified: true },
      pending: { filenames: ['one.sql', 'two.sql'] },
      reviewRequired: true,
      failures: ['DRIFT BASELINE MISMATCH: exact reviewed state.'],
      drift: { pendingConflicts: [] },
      recommendation: 'DO NOT PUSH',
    },
  };

  const result = applyExactSecurityRemediationFailures({
    gate,
    allowance: { approved: true },
    replay: { pass: true },
    allowHighRisk: true,
  });
  assert.deepEqual(result.report.failures, []);
  assert.equal(result.exitCode, 0);
});

test('failure allowance preserves an uncovered conflict blocker when no conflicts are reported', () => {
  const gate = {
    exitCode: 1,
    report: {
      linked: { verified: true },
      pending: { filenames: ['one.sql', 'two.sql'] },
      reviewRequired: true,
      failures: [
        'T4 migration conflicts detected (1 unapproved); historical drift baselines cannot authorize conflicts.',
        'DRIFT BASELINE MISMATCH: exact reviewed state.',
      ],
      drift: { pendingConflicts: [] },
      recommendation: 'DO NOT PUSH',
    },
  };

  const result = applyExactSecurityRemediationFailures({
    gate,
    allowance: { approved: true },
    replay: { pass: true },
    allowHighRisk: true,
  });
  assert.deepEqual(result.report.failures, [
    'T4 migration conflicts detected (1 unapproved); historical drift baselines cannot authorize conflicts.',
  ]);
  assert.equal(result.exitCode, 1);
});

test('failure allowance remains fail-closed when pending conflict evidence is absent', () => {
  const gate = {
    exitCode: 1,
    report: {
      linked: { verified: true },
      pending: { filenames: ['one.sql', 'two.sql'] },
      reviewRequired: true,
      failures: ['DRIFT BASELINE MISMATCH: exact reviewed state.'],
      drift: {},
      recommendation: 'DO NOT PUSH',
    },
  };

  const before = structuredClone(gate);
  const result = applyExactSecurityRemediationFailures({
    gate,
    allowance: { approved: true },
    replay: { pass: true },
    allowHighRisk: true,
  });
  assert.deepEqual(result, before);
});
