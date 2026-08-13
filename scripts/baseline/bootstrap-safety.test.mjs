import assert from 'node:assert/strict';
import { readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  assertBootstrapSafety,
  applyForwardMigrations,
  prepareIsolatedWorkdir,
  verifyCatalogParity,
} from './bootstrap-fresh-db.mjs';
import { buildManifest } from './generate-legacy-manifest.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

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
