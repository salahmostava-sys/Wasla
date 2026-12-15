#!/usr/bin/env node

import { readdirSync } from 'node:fs';
import path from 'node:path';

/** Same order as the default sort() (UTF-16 code units), made explicit. */
const compareCodeUnits = (a, b) => {
  if (a < b) return -1;
  return a > b ? 1 : 0;
};

const MIGRATION_NAME = /^(\d{14})_([a-z0-9][a-z0-9_-]*)\.sql$/u;

export function listLocalMigrations(migrationsDirectory) {
  return readdirSync(migrationsDirectory)
    .filter((name) => name.endsWith('.sql'))
    .map((filename) => {
      const match = filename.match(MIGRATION_NAME);
      if (!match) {
        return { filename, version: null, valid: false };
      }
      return { filename, version: match[1], valid: true };
    })
    .sort((a, b) => a.version.localeCompare(b.version));
}

export function listPendingLocalMigrations(migrationsDirectory, immutableThrough) {
  return listLocalMigrations(migrationsDirectory)
    .filter((item) => item.valid && item.version > immutableThrough)
    .map((item) => item.filename);
}

export function parseMigrationListOutput(output) {
  const firstBrace = output.indexOf('{');
  const lastBrace = output.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace >= firstBrace) {
    try {
      const payload = JSON.parse(output.slice(firstBrace, lastBrace + 1));
      if (Array.isArray(payload.migrations)) {
        return payload.migrations
          .map((migration) => ({
            local: /^\d{14}$/u.test(String(migration.local ?? '')) ? String(migration.local) : null,
            remote: /^\d{14}$/u.test(String(migration.remote ?? '')) ? String(migration.remote) : null,
          }))
          .filter((migration) => migration.local || migration.remote);
      }
    } catch {
      // Fall through to the table parser. Validation rejects an empty result fail-closed.
    }
  }
  const rows = [];
  const migrationVersion = (cell) => {
    // Strips ANSI colour escapes (ESC [ ... m) from CLI output; the control char is intentional.
    const normalized = cell.replace(/\x1b\[[0-9;]*m/gu, '').trim().replace(/^`|`$/gu, '').trim(); // skipcq: JS-0004, JS-W1035
    return /^\d{14}$/u.test(normalized) ? normalized : null;
  };
  for (const line of output.split(/\r?\n/u)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('─') || /LOCAL|REMOTE|TIME/i.test(trimmed)) continue;
    const parts = trimmed.split(/[│|]/u).map((part) => part.trim());
    if (parts.length < 2) continue;
    const local = migrationVersion(parts[0]);
    const remote = migrationVersion(parts[1]);
    if (!local && !remote) continue;
    rows.push({ local, remote });
  }
  return rows;
}

export function validateMigrationHistory(rows, { localVersions }) {
  const errors = [];
  const localSet = new Set(localVersions);
  const remoteOnly = [];
  const pendingRemote = [];
  const mismatched = [];

  if (rows.length === 0 && localVersions.length > 0) {
    errors.push('Linked migration history is unverified: no migration rows were parsed');
  }

  for (const row of rows) {
    if (row.remote && !row.local) {
      remoteOnly.push(row.remote);
    }
    if (row.local && !row.remote) {
      pendingRemote.push(row.local);
    }
    if (row.local && row.remote && row.local !== row.remote) {
      mismatched.push(row);
    }
    if (row.remote && !localSet.has(row.remote)) {
      errors.push(`Remote migration ${row.remote} has no matching local file`);
    }
  }

  if (remoteOnly.length > 0) {
    errors.push(`Remote-only migration versions: ${remoteOnly.join(', ')}`);
  }
  if (mismatched.length > 0) {
    errors.push(
      `Local/remote version mismatch: ${mismatched
        .map((row) => `${row.local} vs ${row.remote}`)
        .join(', ')}`,
    );
  }

  const remoteVersions = rows.map((row) => row.remote).filter(Boolean).sort();
  for (let index = 1; index < remoteVersions.length; index += 1) {
    if (remoteVersions[index] < remoteVersions[index - 1]) {
      errors.push('Remote migration history is not monotonic');
      break;
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    pendingRemote,
    remoteLatest: remoteVersions.at(-1) ?? null,
  };
}

export function parseDryRunOutput(output) {
  const pending = [];
  const normalized = output.replace(/\r/gu, '');

  if (/Remote database is up to date|No migrations to push|nothing to push/iu.test(normalized)) {
    return { pending, upToDate: true };
  }

  for (const line of normalized.split('\n')) {
    const bullet = line.match(/[•*]\s*(\d{14}_[\w-]+\.sql)/u);
    if (bullet) {
      pending.push(bullet[1]);
      continue;
    }
    const plain = line.match(/(\d{14}_[\w-]+\.sql)/u);
    if (plain && /push|apply|migration/iu.test(normalized)) {
      pending.push(plain[1]);
    }
  }

  return { pending: [...new Set(pending)], upToDate: pending.length === 0 };
}

export function parseCatalogQueryOutput(output) {
  const firstBrace = output.indexOf('{');
  const lastBrace = output.lastIndexOf('}');
  if (firstBrace < 0 || lastBrace < firstBrace) {
    throw new Error('Supabase db query did not return a JSON payload');
  }

  const payload = JSON.parse(output.slice(firstBrace, lastBrace + 1));
  const firstRow = Array.isArray(payload) ? payload[0] : payload.rows?.[0];
  const catalog = firstRow?.catalog ?? payload.catalog;
  if (!catalog) {
    throw new Error('Supabase db query did not return a catalog row');
  }
  return catalog;
}

export function parseLintOutput(output) {
  const errors = [];
  const warnings = [];
  const issues = [];
  const firstBrace = output.indexOf('{');
  const lastBrace = output.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace >= firstBrace) {
    try {
      const payload = JSON.parse(output.slice(firstBrace, lastBrace + 1));
      for (const result of payload.results ?? []) {
        for (const issue of result.issues ?? []) {
          const item = {
            function: result.function ?? null,
            level: issue.level ?? 'error',
            message: issue.message ?? 'Supabase lint issue',
          };
          issues.push(item);
          if (item.level === 'error') errors.push(`${item.function ?? 'unknown'}: ${item.message}`);
          else if (item.level === 'warning') warnings.push(`${item.function ?? 'unknown'}: ${item.message}`);
        }
      }
    } catch {
      // Fall through to the text parser below. The gate remains fail-closed on command errors.
    }
  }
  for (const line of output.split(/\r?\n/u)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (/^error[:\s]/iu.test(trimmed) || /\berror\b.*lint/iu.test(trimmed)) {
      errors.push(trimmed);
    } else if (/^warn[:\s]/iu.test(trimmed) || /\bwarning\b/iu.test(trimmed)) {
      warnings.push(trimmed);
    }
  }
  if (errors.length === 0 && /lint errors found|errors?:\s*\d+/iu.test(output)) {
    const match = output.match(/errors?:\s*(\d+)/iu);
    if (match && Number(match[1]) > 0) {
      errors.push(`Lint reported ${match[1]} error(s)`);
    }
  }
  return { errors: [...new Set(errors)], warnings: [...new Set(warnings)], issues, raw: output.trim() };
}

export function resolvePendingMigrations({
  dryRunPending,
  localPendingFilenames,
  migrationsDirectory,
}) {
  const dryRunSet = new Set(dryRunPending);
  const localSet = new Set(localPendingFilenames);

  if (dryRunPending.length === 0 && localPendingFilenames.length === 0) {
    return { pending: [], consistent: true, errors: [] };
  }

  const errors = [];
  for (const filename of dryRunSet) {
    if (!localSet.has(filename)) {
      errors.push(`Dry-run would push unexpected migration not pending locally: ${filename}`);
    }
  }
  for (const filename of localSet) {
    if (!dryRunSet.has(filename)) {
      errors.push(`Dry-run did not report pending migration: ${filename}`);
    }
  }

  const pending = [...new Set([...localPendingFilenames, ...dryRunPending])].sort(compareCodeUnits);
  return {
    pending: pending.map((filename) => path.join(migrationsDirectory, filename)),
    pendingFilenames: pending,
    consistent: errors.length === 0,
    errors,
  };
}

export const REQUIRED_SQL_TESTS = [
  'super_admin_authorization.test.sql',
  'rls_financial_integrity.test.sql',
  'absconded_telegram_status.test.sql',
  'profiles_rls.test.sql',
];

// Matched against migration FILENAMES, which are snake_case. These patterns
// deliberately carry no \b anchors: `_` is a word character, so `\bsalary\b`
// never matches inside `20260324200000_salary_engine_rpc.sql` and every rule
// below silently selected nothing. Substring matching is also the safe
// direction for a pre-push gate — a false positive only runs an extra test.
const SENSITIVE_DOMAIN_PATTERNS = [
  { pattern: /(audit|activity)/iu, tests: ['business_activity_audit.test.sql', 'reconciliation_baseline.test.sql'] },
  { pattern: /(profiles|permissions|roles|super_admin|rls|policy|policies)/iu, tests: REQUIRED_SQL_TESTS },
  {
    pattern: /(finance|salary|payroll|transaction|bonus|scheme)/iu,
    tests: [
      'rls_financial_integrity.test.sql',
      'salary_payment_integrity.test.sql',
      'target_bonus_once_per_month.test.sql',
    ],
  },
  { pattern: /(telegram|absconded)/iu, tests: ['absconded_telegram_status.test.sql'] },
  // Drift reconciliation touches policies, triggers and column defaults across
  // several tables at once, so pull in the suite that pins those invariants.
  {
    pattern: /(drift|reconcile|reconciliation)/iu,
    tests: ['target_bonus_once_per_month.test.sql'],
  },
  { pattern: /invoice/iu, tests: ['maintenance_invoice_delete.test.sql'] },
  { pattern: /(telegram|checkin|check_in|rider)/iu, tests: ['telegram_rider_checkin.test.sql'] },
  { pattern: /(violation|cascade)/iu, tests: ['violation_review_cascade.test.sql'] },
  {
    pattern: /(app_targets|table_privileges|service_role|system_settings|acl)/iu,
    tests: ['production_table_acl_hardening.test.sql'],
  },
];

export function selectSqlTestsForPending(pendingFilenames) {
  const selected = new Set(REQUIRED_SQL_TESTS);
  const joined = pendingFilenames.join(' ').toLowerCase();
  for (const rule of SENSITIVE_DOMAIN_PATTERNS) {
    if (rule.pattern.test(joined)) {
      for (const testFile of rule.tests) selected.add(testFile);
    }
  }
  return [...selected].sort(compareCodeUnits);
}
