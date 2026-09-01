#!/usr/bin/env node

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const POLICY_PATH = path.join(REPO_ROOT, 'supabase', 'migration-policy.json');
const MIGRATIONS_DIR = path.join(REPO_ROOT, 'supabase', 'migrations');
const MANIFEST_JSON = path.join(REPO_ROOT, 'supabase', 'baseline', 'legacy-migrations.json');
const MANIFEST_MD = path.join(REPO_ROOT, 'supabase', 'baseline', 'LEGACY_MIGRATION_MANIFEST.md');
const MIGRATION_NAME = /^(\d{14})_/u;

function sha256(filePath) {
  // Git stores migration SQL with LF, while Windows checkouts may expose CRLF.
  // Hash the canonical SQL bytes so the audit manifest is identical on every
  // platform and agrees with the deployment batch digest.
  const canonicalSql = readFileSync(filePath, 'utf8').replace(/\r\n?/gu, '\n');
  return createHash('sha256').update(canonicalSql, 'utf8').digest('hex');
}

function loadPolicy() {
  return JSON.parse(readFileSync(POLICY_PATH, 'utf8'));
}

export function listMigrationFiles() {
  return readdirSync(MIGRATIONS_DIR)
    .filter((name) => name.endsWith('.sql'))
    .sort((left, right) => left.localeCompare(right))
    .map((filename) => {
      const version = filename.match(MIGRATION_NAME)?.[1];
      if (!version) throw new Error(`Invalid migration filename: ${filename}`);
      const filePath = path.join(MIGRATIONS_DIR, filename);
      return {
        version,
        filename,
        relativePath: `supabase/migrations/${filename}`,
        sha256: sha256(filePath),
      };
    });
}

export function buildManifest({ migrations, policy }) {
  const cutoff = policy.baselineHistoryCoverageCutoff;
  const immutableThrough = policy.immutableThrough;
  const covered = migrations.filter((item) => item.version <= cutoff);
  const forward = migrations.filter((item) => item.version > cutoff);
  return {
    generatedAt: new Date().toISOString(),
    terminology: {
      baselineHistoryCoverageCutoff:
        'Last historical migration version incorporated into baseline extraction (not a byte-for-byte snapshot claim).',
      immutableThrough: 'Latest applied Production migration version; all files are immutable.',
    },
    baselineHistoryCoverageCutoff: cutoff,
    immutableThrough,
    coveredHistoricalCount: covered.length,
    forwardAfterCutoffCount: forward.length,
    totalMigrationCount: migrations.length,
    earliestVersion: migrations[0]?.version ?? null,
    latestVersion: migrations[migrations.length - 1]?.version ?? null,
    cutoffFilename: covered[covered.length - 1]?.filename ?? null,
    validationReferences: [
      'supabase/baseline/MIGRATION_INVENTORY.md',
      'supabase/baseline/LOCAL_RUNTIME_VALIDATION.md',
      'supabase/baseline/BEHAVIORAL_VALIDATION.md',
      'supabase/baseline/TIMESTAMPED_FORWARD_MIGRATION_VALIDATION.md',
    ],
    coveredHistoricalMigrations: covered,
    forwardMigrationsAfterCutoff: forward,
  };
}

function readExistingManifest() {
  return existsSync(MANIFEST_JSON) ? JSON.parse(readFileSync(MANIFEST_JSON, 'utf8')) : null;
}

export function resolveGeneratedAt(candidate, existing = readExistingManifest()) {
  if (!existing) return candidate.generatedAt;

  if (typeof existing.generatedAt !== 'string' || Number.isNaN(Date.parse(existing.generatedAt))) {
    return candidate.generatedAt;
  }

  const { generatedAt: _candidateGeneratedAt, ...candidateMetadata } = candidate;
  const { generatedAt: _existingGeneratedAt, ...existingMetadata } = existing;
  return JSON.stringify(candidateMetadata) === JSON.stringify(existingMetadata)
    ? existing.generatedAt
    : candidate.generatedAt;
}

export function renderManifestMarkdown(manifest) {
  return `# Legacy Migration Manifest

**Read-only index — no duplicate SQL archive.**

Historical migration **files remain in** \`supabase/migrations/\`. This manifest records
metadata for audit and baseline bootstrap seeding only.

---

## Summary

| Field | Value |
|-------|-------|
| **Total migrations** | ${manifest.totalMigrationCount} |
| **BASELINE HISTORY COVERAGE CUTOFF** | \`${manifest.baselineHistoryCoverageCutoff}\` |
| **Cutoff file** | \`${manifest.cutoffFilename}\` |
| **Covered historical count** | ${manifest.coveredHistoricalCount} |
| **Forward after cutoff** | ${manifest.forwardAfterCutoffCount} |
| **Earliest version** | \`${manifest.earliestVersion}\` |
| **Immutable through (Production)** | \`${manifest.immutableThrough}\` |
| **Generated** | ${manifest.generatedAt} |

---

## Terminology

**BASELINE HISTORY COVERAGE CUTOFF:** \`${manifest.baselineHistoryCoverageCutoff}\`

\`supabase/baseline/001–008\` is the validated canonical fresh-database state derived from
historical migrations through this cutoff, including documented execution, fidelity, and
security repairs. It is **not** a literal byte-for-byte Production snapshot at this timestamp.

---

## Forward migrations (after cutoff)

${manifest.forwardMigrationsAfterCutoff.map((item) => `- \`${item.version}\` — \`${item.filename}\``).join('\n')}

---

## Validation references

${manifest.validationReferences.map((item) => `- \`${item}\``).join('\n')}

---

## Covered historical migrations (${manifest.coveredHistoricalCount})

See \`legacy-migrations.json\` for the full list with SHA-256 hashes.

| Version | Filename | SHA-256 (prefix) |
| --- | --- | --- |
${manifest.coveredHistoricalMigrations
  .slice(0, 10)
  .map((item) => `| \`${item.version}\` | \`${item.filename}\` | \`${item.sha256.slice(0, 16)}…\` |`)
  .join('\n')}
| … | … | … |
| \`${manifest.coveredHistoricalMigrations.at(-1)?.version}\` | \`${manifest.coveredHistoricalMigrations.at(-1)?.filename}\` | \`${manifest.coveredHistoricalMigrations.at(-1)?.sha256.slice(0, 16)}…\` |

*Full manifest: \`legacy-migrations.json\`*
`;
}

async function main() {
  const policy = loadPolicy();
  const migrations = listMigrationFiles();
  const candidate = buildManifest({ migrations, policy });
  const manifest = { ...candidate, generatedAt: resolveGeneratedAt(candidate) };
  writeFileSync(MANIFEST_JSON, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  writeFileSync(MANIFEST_MD, renderManifestMarkdown(manifest), 'utf8');
  process.stdout.write(
    `Legacy migration manifest written: ${manifest.coveredHistoricalCount} covered + ${manifest.forwardAfterCutoffCount} forward = ${manifest.totalMigrationCount} total.\n`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    process.stderr.write(`${error.stack ?? error.message}\n`);
    process.exitCode = 1;
  });
}
