import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildManifest, listMigrationFiles, renderManifestMarkdown } from '../../../scripts/baseline/generate-legacy-manifest.mjs';
import { evaluateChanges } from '../../../scripts/check-migration-history.mjs';

test('current pending repair is forward-only and its manifest matches canonical source hashes', async () => {
  const policy = JSON.parse(await readFile(new URL('../../../supabase/migration-policy.json', import.meta.url), 'utf8'));
  const manifest = JSON.parse(await readFile(new URL('../../../supabase/baseline/legacy-migrations.json', import.meta.url), 'utf8'));
  const computed = buildManifest({ migrations: listMigrationFiles(), policy });
  computed.generatedAt = manifest.generatedAt;
  assert.deepEqual(manifest, computed);
  const markdown = await readFile(new URL('../../../supabase/baseline/LEGACY_MIGRATION_MANIFEST.md', import.meta.url), 'utf8');
  assert.equal(markdown.replace(/\r\n/g, '\n'), renderManifestMarkdown(manifest).replace(/\r\n/g, '\n'));
  const name = 'supabase/migrations/20261004114426_account_session_and_order_month_guards.sql';
  const sql = await readFile(new URL('../../../' + name, import.meta.url), 'utf8');
  assert.deepEqual(evaluateChanges({ changes: [{ status: 'A', path: name }],
    immutableThrough: policy.immutableThrough, newFiles: [{ name, sql }] }), []);
  assert.equal(policy.immutableThrough, '20260919235019');
  assert.equal(policy.forwardMigrationsAfterCutoff.includes(name.split('/').at(-1)), false);
});
