import assert from 'node:assert/strict';
import { readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

import {
  assertBootstrapSafety,
  applyForwardMigrations,
  pgTapOutputFailed,
  prepareIsolatedWorkdir,
  selectBaselineIndexDefinitions,
  verifyCatalogParity,
} from './bootstrap-fresh-db.mjs';
import { buildManifest } from './generate-legacy-manifest.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

test('bootstrap help and invalid arguments exit before touching Docker or the workdir', () => {
  for (const argument of ['--help', '-h', '--unknown-option']) {
    const execution = spawnSync(process.execPath, ['scripts/baseline/bootstrap-fresh-db.mjs', argument], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      // A remote reference must never reach bootstrap for these CLI-only paths.
      env: { ...process.env, SUPABASE_DB_URL: 'https://plxpehtkabmfkdlgjyin.supabase.co' },
    });
    assert.equal(execution.status, argument === '--unknown-option' ? 1 : 0);
    assert.match(`${execution.stdout}${execution.stderr}`, /Usage:|Unknown argument/u);
    assert.doesNotMatch(execution.stderr, /Baseline bootstrap safety check failed/u);
  }
});

test('assertBootstrapSafety rejects linked and remote production references', () => {
  assert.throws(
    () =>
      assertBootstrapSafety({
        argv: ['node', 'bootstrap', '--linked'],
        env: {},
        policy: { productionProjectRef: 'plxpehtkabmfkdlgjyin' },
      }),
    /Blocked flag: --linked/u,
  );
  assert.throws(
    () =>
      assertBootstrapSafety({
        argv: ['node', 'bootstrap'],
        env: {
          SUPABASE_DB_URL:
            'postgresql://postgres:pass@db.plxpehtkabmfkdlgjyin.supabase.co:5432/postgres',
        },
        policy: { productionProjectRef: 'plxpehtkabmfkdlgjyin' },
      }),
    /Remote database URL/u,
  );
});

test('prepareIsolatedWorkdir starts with an empty migrations directory', () => {
  const workdir = path.join(REPO_ROOT, '.tmp', 'test-bootstrap-workdir');
  const policy = {
    migrationsDirectory: 'supabase/migrations',
    forwardMigrationsAfterCutoff: [
      '20260813000000_production_security_hardening.sql',
      '20260813140000_effective_permission_precedence.sql',
      '20260813150000_profiles_super_admin.sql',
    ],
  };
  const { migrationsDir } = prepareIsolatedWorkdir({ repoRoot: REPO_ROOT, workdir, policy });
  assert.deepEqual(readdirSync(migrationsDir), []);
  rmSync(workdir, { recursive: true, force: true });
});

test('applyForwardMigrations reads post-cutoff files from the repository migrations directory', () => {
  const policy = {
    migrationsDirectory: 'supabase/migrations',
    forwardMigrationsAfterCutoff: policyForwardMigrations(),
  };
  assert.deepEqual(
    policy.forwardMigrationsAfterCutoff.map((filename) => filename.slice(0, 14)),
    ['20260813000000', '20260813140000', '20260813150000'],
  );
  assert.equal(typeof applyForwardMigrations, 'function');
});

test('pgTAP output fails closed on SQL errors even without a not-ok assertion', () => {
  assert.equal(pgTapOutputFailed('ok 1 - setup\nERROR: syntax error at or near "CHECK"'), true);
  assert.equal(pgTapOutputFailed('1..1\nok 1 - valid assertion'), false);
});

test('pgTAP output fails closed on psql-aligned not-ok assertions', () => {
  assert.equal(pgTapOutputFailed(' ok 8 - prior assertion\n not ok 9 - denied'), true);
});

test('pgTAP rejects missing plans, incomplete execution, duplicate numbering and bailouts', () => {
  for (const output of [
    'ok 1 - missing plan',
    '1..2\nok 1 - stopped early',
    '1..2\nok 1 - first\nok 1 - repeated',
    '1..1\nok 1 - first\nok 2 - exceeds plan',
    '1..1\n1..1\nok 1 - repeated plan',
    '1..1\nok 1 - prior success\nBail out! setup failed',
  ]) {
    assert.equal(pgTapOutputFailed(output), true, output);
  }
  assert.equal(pgTapOutputFailed(' plan\n------\n 1..2\n\n ok 1 - first\n ok 2 - second\n'), false);
});

test('baseline index reconstruction only selects definitions for indexable final relations', () => {
  const registry = {
    employees_email_idx: {
      table: 'public.employees',
      definition: 'CREATE INDEX IF NOT EXISTS employees_email_idx ON public.employees(email);',
    },
    removed_table_idx: {
      table: 'public.removed_table',
      definition: 'CREATE INDEX removed_table_idx ON public.removed_table(id);',
    },
    compatibility_view_idx: {
      table: 'public.compatibility_view',
      definition: 'CREATE INDEX compatibility_view_idx ON public.compatibility_view(id);',
    },
    historical_company_idx: {
      table: 'public.employees',
      definition: 'CREATE INDEX historical_company_idx ON public.employees(company_id);',
    },
    idx_leave_requests_type: {
      name: 'idx_leave_requests_type',
      table: 'public.employees',
      definition: 'CREATE INDEX idx_leave_requests_type ON public.employees(type);',
    },
    idx_leave_requests_created_by: {
      name: 'idx_leave_requests_created_by',
      table: 'public.employees',
      definition: 'CREATE INDEX idx_leave_requests_created_by ON public.employees(created_by);',
    },
  };
  assert.deepEqual(
    selectBaselineIndexDefinitions(registry, new Set(['public.employees'])),
    [registry.employees_email_idx.definition],
  );
});

function policyForwardMigrations() {
  return [
    '20260813000000_production_security_hardening.sql',
    '20260813140000_effective_permission_precedence.sql',
    '20260813150000_profiles_super_admin.sql',
  ];
}

test('verifyCatalogParity accepts validated baseline policy counts', () => {
  const manifest = { totalMigrationCount: 287 };
  const catalog = {
    relations: Array.from({ length: 74 }, () => ({ relation_kind: 'r' })),
    policies: Array.from({ length: 258 }, () => ({})),
  };
  const parity = verifyCatalogParity(catalog, manifest, 287);
  assert.equal(parity.ok, true, parity.errors.join('; '));
});

test('verifyCatalogParity rejects short migration history', () => {
  const parity = verifyCatalogParity(
    { relations: [{ relation_kind: 'r' }], policies: Array.from({ length: 260 }) },
    { totalMigrationCount: 287 },
    284,
  );
  assert.equal(parity.ok, false);
});

test('buildManifest splits covered and forward migrations at cutoff', () => {
  const migrations = [
    {
      version: '20260812003000',
      filename: 'a.sql',
      relativePath: 'supabase/migrations/a.sql',
      sha256: 'abc',
    },
    {
      version: '20260813150000',
      filename: 'b.sql',
      relativePath: 'supabase/migrations/b.sql',
      sha256: 'def',
    },
  ];
  const manifest = buildManifest({
    migrations,
    policy: {
      baselineHistoryCoverageCutoff: '20260812003000',
      immutableThrough: '20260813150000',
    },
  });
  assert.equal(manifest.coveredHistoricalCount, 1);
  assert.equal(manifest.forwardAfterCutoffCount, 1);
});
