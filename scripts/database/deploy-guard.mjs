#!/usr/bin/env node

// Guard functions for the single approved Production deployment path
// (scripts/database/deploy-production.mjs / `npm run db:deploy:production`).
//
// Kept separate from prepush-gate.mjs so these specific safety properties —
// project-ref pinning, destructive-operation detection, backup-evidence shape,
// and immutableThrough staleness — are independently unit-testable without
// spinning up Docker or a linked project. See deploy-guard.test.mjs.

import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { splitSqlStatements } from '../check-migration-history.mjs';

// Subcommands no repository script or CI workflow may invoke directly, ever.
// The only exception is deploy-production.mjs's own guarded `db push --linked`
// call, which this list does not need to match against because it never
// shells out to a *string* containing these — it calls the Supabase CLI with
// an argv array it constructs itself, not a copy-pasted command line.
export const BLOCKED_RAW_COMMANDS = [
  'migration repair',
  'db reset --linked',
  'db reset  --linked',
];

const SCAN_EXTENSIONS = new Set(['.mjs', '.js', '.json', '.yml', '.yaml']);
const SCAN_SKIP_DIRS = new Set(['node_modules', 'dist', 'build', '.git', '.tmp', 'coverage', '.backups']);

// These files legitimately hold the blocked phrases as GUARD DATA (a denylist
// they check incoming input against) rather than as an executable invocation.
// Every other file in scripts/, package.json, and CI workflows must be clean.
const SCAN_EXEMPT_FILES = new Set([
  path.join('scripts', 'database', 'deploy-guard.mjs'),
  path.join('scripts', 'database', 'deploy-guard.test.mjs'),
  path.join('scripts', 'database', 'deploy-production.mjs'),
  path.join('scripts', 'baseline', 'bootstrap-fresh-db.mjs'),
]);

/**
 * Asserts the linked project ref is exactly the expected Production ref.
 * Never relinks, never guesses — an absent or mismatched ref fails closed.
 */
export function assertProductionProjectRef({ linkedRef, expectedRef }) {
  const errors = [];
  if (!linkedRef) {
    errors.push('No linked Supabase project ref found — refusing to deploy.');
  } else if (linkedRef !== expectedRef) {
    errors.push(
      `Linked project ref "${linkedRef}" does not match the expected Production ref "${expectedRef}" — refusing to deploy.`,
    );
  }
  return { ok: errors.length === 0, errors };
}

/**
 * Narrower than prepush-sql-risk.mjs's general HIGH/MEDIUM/LOW scanner: this
 * flags only statements that can destroy or overwrite EXISTING rows — the
 * specific condition that makes a documented backup mandatory. A HIGH-risk
 * finding from the general scanner (e.g. GRANT/REVOKE, SECURITY DEFINER) is
 * not itself a data-loss event and must not trip the backup requirement.
 */
const DESTRUCTIVE_PATTERNS = [
  { pattern: /\bDELETE\s+FROM\b/iu, label: 'DELETE' },
  { pattern: /\bTRUNCATE\b/iu, label: 'TRUNCATE' },
  { pattern: /\bDROP\s+TABLE\b/iu, label: 'DROP TABLE' },
  { pattern: /\bDROP\s+COLUMN\b/iu, label: 'DROP COLUMN' },
  { pattern: /\bALTER\s+COLUMN\b[\s\S]*?\bTYPE\b/iu, label: 'ALTER COLUMN TYPE' },
];

export function containsDataDestructiveOperations(sql) {
  const findings = [];
  for (const statement of splitSqlStatements(sql)) {
    const normalized = statement.replace(/\s+/gu, ' ').trim();
    if (!normalized) continue;
    for (const rule of DESTRUCTIVE_PATTERNS) {
      if (rule.pattern.test(normalized)) {
        findings.push({ label: rule.label, excerpt: normalized.slice(0, 160) });
      }
    }
  }
  return { destructive: findings.length > 0, findings };
}

export function scanPendingFilesForDataLoss(pendingFilePaths) {
  const byFile = [];
  for (const filePath of pendingFilePaths) {
    const sql = readFileSync(filePath, 'utf8');
    const result = containsDataDestructiveOperations(sql);
    if (result.destructive) {
      byFile.push({ file: filePath, findings: result.findings });
    }
  }
  return byFile;
}

/**
 * Validates the SHAPE of a backup-evidence record for a migration batch that
 * contains data-destructive SQL. Does not re-verify the checksums against
 * disk (deploy-production.mjs does that separately, since it needs to read
 * the actual files) — this only proves the evidence document itself is
 * complete enough to mean something.
 */
export function validateBackupEvidence(evidence) {
  const errors = [];
  if (!evidence || typeof evidence !== 'object') {
    return { ok: false, errors: ['Backup evidence is missing or not a JSON object.'] };
  }

  const requireString = (field) => {
    if (typeof evidence[field] !== 'string' || evidence[field].trim() === '') {
      errors.push(`Backup evidence missing required field: ${field}`);
    }
  };
  const requireSha256 = (field) => {
    if (!/^[0-9a-f]{64}$/iu.test(String(evidence[field] ?? ''))) {
      errors.push(`Backup evidence field "${field}" is not a valid SHA-256 hex digest`);
    }
  };

  requireString('backupSqlPath');
  requireSha256('backupSqlSha256');
  requireString('backupJsonPath');
  requireSha256('backupJsonSha256');

  if (!Number.isInteger(evidence.rowCount) || evidence.rowCount < 0) {
    errors.push('Backup evidence field "rowCount" must be a non-negative integer');
  }

  if (!evidence.restoreValidation || evidence.restoreValidation.pass !== true) {
    errors.push('Backup evidence must record a passed restore validation (restoreValidation.pass === true)');
  }

  const ack = evidence.humanAcknowledgement;
  if (!ack || typeof ack.by !== 'string' || ack.by.trim() === '' || typeof ack.statement !== 'string' || ack.statement.trim() === '') {
    errors.push('Backup evidence must record an explicit humanAcknowledgement.by and .statement — data-loss approval must be human, not assumed');
  }

  return { ok: errors.length === 0, errors };
}

/**
 * A6/A9: the policy's immutableThrough must never lag behind what is actually
 * applied to Production. This is deliberately compared against the linked
 * project's OWN read-only migration list (the caller passes remoteLatest from
 * that read-only check) — never against a value we assume or hardcode here.
 */
export function checkImmutableCutoffFreshness({ policyImmutableThrough, remoteLatest }) {
  if (!remoteLatest) {
    return { stale: false, reason: 'Remote latest unknown — cannot evaluate staleness.' };
  }
  if (remoteLatest > policyImmutableThrough) {
    return {
      stale: true,
      reason: `Production's latest applied migration (${remoteLatest}) is newer than supabase/migration-policy.json's immutableThrough (${policyImmutableThrough}). Update the policy file before relying on immutability guarantees.`,
    };
  }
  return { stale: false, reason: null };
}

function walkFiles(dir) {
  const results = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SCAN_SKIP_DIRS.has(entry.name)) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(fullPath));
    } else if (SCAN_EXTENSIONS.has(path.extname(entry.name))) {
      results.push(fullPath);
    }
  }
  return results;
}

/**
 * A4/A10: proves no repository script, package.json entry, or CI workflow
 * directly invokes a blocked Supabase subcommand as an executable command
 * line. Documentation mentioning the forbidden phrase in prose (checklists,
 * policy docs) is not scanned — only the executable surfaces are: JS/MJS
 * scripts, package.json, and .github/workflows/*.yml(.yaml).
 */
export function scanRepositoryForBlockedCommands(repoRoot) {
  const scanRoots = [
    path.join(repoRoot, 'scripts'),
    path.join(repoRoot, '.github', 'workflows'),
    path.join(repoRoot, 'package.json'),
  ];

  const violations = [];
  for (const root of scanRoots) {
    let files;
    try {
      files = root.endsWith('.json') ? [root] : walkFiles(root);
    } catch {
      continue; // Root doesn't exist in this checkout — nothing to scan.
    }
    for (const filePath of files) {
      const relative = path.relative(repoRoot, filePath);
      if (SCAN_EXEMPT_FILES.has(relative)) continue;
      const content = readFileSync(filePath, 'utf8');
      for (const blocked of BLOCKED_RAW_COMMANDS) {
        if (content.includes(blocked)) {
          violations.push({ file: relative, blocked });
        }
      }
    }
  }
  return { ok: violations.length === 0, violations };
}
