#!/usr/bin/env node

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const POLICY_PATH = path.join(REPO_ROOT, 'supabase', 'migration-policy.json');
const POLICY_REPO_PATH = 'supabase/migration-policy.json';
const MIGRATION_NAME = /^(\d{14})_([a-z0-9][a-z0-9_-]*)\.sql$/u;
const GIT_EXECUTABLE =
  process.platform === 'win32'
    ? 'C:\\Program Files\\Git\\cmd\\git.exe'
    : '/usr/bin/git';

function normalizeIdentifier(value) {
  return value
    .trim()
    .split('.')
    .map((part) => part.trim().replace(/^"|"$/gu, '').replaceAll('""', '"').toLowerCase())
    .join('.');
}

function normalizeSql(value) {
  return value.replace(/\s+/gu, ' ').trim().toLowerCase();
}

function stripLeadingComments(value) {
  let sql = value.trimStart().replace(/^\uFEFF/u, '');
  while (sql.startsWith('--') || sql.startsWith('/*')) {
    if (sql.startsWith('--')) {
      const newline = sql.indexOf('\n');
      sql = newline < 0 ? '' : sql.slice(newline + 1).trimStart();
      continue;
    }
    const end = sql.indexOf('*/', 2);
    if (end < 0) return sql;
    sql = sql.slice(end + 2).trimStart();
  }
  return sql;
}

export function splitSqlStatements(sql) {
  const statements = [];
  let start = 0;
  let index = 0;
  let quote = null;
  let dollarTag = null;
  let blockDepth = 0;
  let lineComment = false;

  while (index < sql.length) {
    const current = sql[index];
    const following = sql[index + 1] ?? '';

    if (lineComment) {
      if (current === '\n') lineComment = false;
      index += 1;
      continue;
    }
    if (blockDepth > 0) {
      if (current === '/' && following === '*') {
        blockDepth += 1;
        index += 2;
      } else if (current === '*' && following === '/') {
        blockDepth -= 1;
        index += 2;
      } else {
        index += 1;
      }
      continue;
    }
    if (dollarTag) {
      if (sql.startsWith(dollarTag, index)) {
        index += dollarTag.length;
        dollarTag = null;
      } else {
        index += 1;
      }
      continue;
    }
    if (quote) {
      if (current === quote) {
        if (following === quote) {
          index += 2;
          continue;
        }
        quote = null;
      }
      index += 1;
      continue;
    }

    if (current === '-' && following === '-') {
      lineComment = true;
      index += 2;
    } else if (current === '/' && following === '*') {
      blockDepth = 1;
      index += 2;
    } else if (current === "'" || current === '"') {
      quote = current;
      index += 1;
    } else if (current === '$') {
      const match = sql.slice(index).match(/^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/u);
      if (match) {
        dollarTag = match[0];
        index += dollarTag.length;
      } else {
        index += 1;
      }
    } else if (current === ';') {
      const statement = sql.slice(start, index + 1).trim();
      if (statement) statements.push(statement);
      start = index + 1;
      index += 1;
    } else {
      index += 1;
    }
  }

  const trailing = sql.slice(start).trim();
  if (trailing) statements.push(trailing);
  return statements;
}

function findMatchingParenthesis(sql, openingIndex) {
  let depth = 0;
  let quote = null;
  for (let index = openingIndex; index < sql.length; index += 1) {
    const current = sql[index];
    const following = sql[index + 1] ?? '';
    if (quote) {
      if (current === quote) {
        if (following === quote) {
          index += 1;
        } else {
          quote = null;
        }
      }
      continue;
    }
    if (current === "'" || current === '"') {
      quote = current;
    } else if (current === '(') {
      depth += 1;
    } else if (current === ')') {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
}

function functionIdentity(statement) {
  const match = statement.match(
    /^CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+((?:"[^"]+"|[A-Za-z_][\w$]*)(?:\s*\.\s*(?:"[^"]+"|[A-Za-z_][\w$]*))?)\s*\(/iu,
  );
  if (!match) return null;
  const opening = statement.indexOf('(', match.index + match[0].length - 1);
  const closing = findMatchingParenthesis(statement, opening);
  if (closing < 0) return null;
  const args = statement
    .slice(opening + 1, closing)
    .replace(/\bDEFAULT\b[\s\S]*?(?=,|$)/giu, '')
    .split(',')
    .map(arg => arg.split('=', 1)[0].trimEnd())
    .join(',');
  return `function:${normalizeIdentifier(match[1])}(${normalizeSql(args)})`;
}

function relationIdentity(statement) {
  const relation = statement.match(
    /^CREATE\s+(?:OR\s+REPLACE\s+)?(MATERIALIZED\s+VIEW|VIEW|TABLE)\s+(?:IF\s+NOT\s+EXISTS\s+)?((?:"[^"]+"|[A-Za-z_][\w$]*)(?:\s*\.\s*(?:"[^"]+"|[A-Za-z_][\w$]*))?)/iu,
  );
  return relation ? `${normalizeSql(relation[1])}:${normalizeIdentifier(relation[2])}` : null;
}

function policyIdentity(statement) {
  const policy = statement.match(
    /^CREATE\s+POLICY\s+("(?:[^"]|"")+"|[A-Za-z_][\w$]*)\s+ON\s+((?:"[^"]+"|[A-Za-z_][\w$]*)(?:\s*\.\s*(?:"[^"]+"|[A-Za-z_][\w$]*))?)/iu,
  );
  return policy ? `policy:${normalizeIdentifier(policy[2])}:${normalizeIdentifier(policy[1])}` : null;
}

function triggerIdentity(statement) {
  const trigger = statement.match(
    /^CREATE\s+(?:OR\s+REPLACE\s+)?TRIGGER\s+("(?:[^"]|"")+"|[A-Za-z_][\w$]*)/iu,
  );
  const triggerTable = trigger && statement.slice(trigger[0].length).match(
    /\sON\s+((?:"[^"]+"|[A-Za-z_][\w$]*)(?:\s*\.\s*(?:"[^"]+"|[A-Za-z_][\w$]*))?)/iu,
  );
  return triggerTable ? `trigger:${normalizeIdentifier(triggerTable[1])}:${normalizeIdentifier(trigger[1])}` : null;
}

function indexIdentity(statement) {
  const index = statement.match(
    /^CREATE\s+(?:UNIQUE\s+)?INDEX\s+(?:CONCURRENTLY\s+)?(?:IF\s+NOT\s+EXISTS\s+)?((?:"[^"]+"|[A-Za-z_][\w$]*)(?:\s*\.\s*(?:"[^"]+"|[A-Za-z_][\w$]*))?)/iu,
  );
  return index ? `index:${normalizeIdentifier(index[1])}` : null;
}

// The first matcher that recognises a statement owns it, mirroring CREATE statement precedence.
const DEFINITION_MATCHERS = [functionIdentity, relationIdentity, policyIdentity, triggerIdentity, indexIdentity];

export function extractDefinedObjects(sql) {
  const definitions = [];
  for (const rawStatement of splitSqlStatements(sql)) {
    const statement = stripLeadingComments(rawStatement);
    const key = statement ? DEFINITION_MATCHERS.map(match => match(statement)).find(Boolean) : null;
    if (key) definitions.push(key);
  }
  return definitions;
}

export function findDuplicateDefinitions(files) {
  const owners = new Map();
  for (const file of files) {
    for (const object of extractDefinedObjects(file.sql)) {
      const occurrences = owners.get(object) ?? [];
      occurrences.push(file.name);
      owners.set(object, occurrences);
    }
  }
  return [...owners.entries()]
    .filter(([, occurrences]) => occurrences.length > 1)
    .map(([object, occurrences]) => ({ object, occurrences }));
}

function git(args) {
  return execFileSync(GIT_EXECUTABLE, args, { cwd: REPO_ROOT, encoding: 'utf8' }).trim();
}

function isValidGitRef(value) {
  if (!value || /^0+$/u.test(value)) return false;
  try {
    git(['rev-parse', '--verify', `${value}^{commit}`]);
    return true;
  } catch {
    return false;
  }
}

/**
 * Diff checks must use the immutable boundary that existed at the diff's merge
 * base. A multi-commit push may add a valid forward migration and then record
 * its deployment by advancing immutableThrough; judging the whole push with
 * the final boundary incorrectly labels that migration as backdated.
 */
export function resolveChangeImmutableThrough(
  base,
  currentImmutableThrough,
  { isValidRef = isValidGitRef, runGit = git } = {},
) {
  if (!base || !isValidRef(base)) return currentImmutableThrough;

  const comparisonCommit = runGit(['merge-base', base, 'HEAD']);
  const comparisonPolicy = JSON.parse(
    runGit(['show', `${comparisonCommit}:${POLICY_REPO_PATH}`]),
  );
  const comparisonBoundary = comparisonPolicy.immutableThrough;
  if (typeof comparisonBoundary !== 'string' || !/^\d{14}$/u.test(comparisonBoundary)) {
    throw new Error(`Invalid immutableThrough in migration policy at ${comparisonCommit}`);
  }
  return comparisonBoundary;
}

function parseNameStatus(output) {
  if (!output) return [];
  return output.split(/\r?\n/u).flatMap((line) => {
    const parts = line.split('\t');
    const status = parts[0];
    if (status.startsWith('R') || status.startsWith('C')) {
      return [{ status: status[0], oldPath: parts[1], path: parts[2] }];
    }
    return [{ status: status[0], path: parts[1] }];
  });
}

function changedPaths(base, globPath) {
  if (isValidGitRef(base)) {
    return parseNameStatus(git(['diff', '--name-status', `${base}...HEAD`, '--', globPath]));
  }
  const tracked = parseNameStatus(git(['diff', '--name-status', 'HEAD', '--', globPath]));
  const untracked = git(['ls-files', '--others', '--exclude-standard', '--', globPath]);
  const additions = untracked
    ? untracked.split(/\r?\n/u).map((filePath) => ({ status: 'A', path: filePath }))
    : [];
  return [...tracked, ...additions];
}

/**
 * Resolve the branch used to authorize baseline maintenance.
 *
 * Only the locally checked-out branch counts. GITHUB_HEAD_REF (and the other
 * ref variables Actions exports) carry the PR's *source* branch name, which the
 * PR author chooses — including from a fork. Trusting it would let anyone claim
 * an approved branch name and unlock edits to the canonical baseline, so it is
 * ignored entirely.
 *
 * The practical effect is that baseline maintenance is a local, trusted-checkout
 * workflow. In CI a pull request is built from a detached HEAD, so there is no
 * current branch, no approval is granted, and the check fails closed.
 *
 * Applied-migration immutability does not depend on any of this — it is
 * enforced unconditionally by evaluateChanges().
 */
export function resolveMaintenanceBranch({ env = {}, readLocalBranch = () => '' } = {}) {
  const local = (readLocalBranch() ?? '').trim();
  if (local) return local;
  // Detached HEAD (typical in CI). Deliberately do NOT fall back to
  // GITHUB_HEAD_REF / GITHUB_REF_NAME — those are PR-author controlled.
  void env;
  return '';
}

export function evaluateBaselineChanges(
  changes,
  {
    maintenanceRequested = false,
    branch = '',
    baselineDirectory = 'supabase/baseline',
    baselineSqlFiles = [],
    maintenancePolicy = {},
  } = {},
) {
  const normalizedDirectory = baselineDirectory.replaceAll('\\', '/').replace(/\/$/u, '');
  const protectedChanges = [];
  for (const change of changes) {
    for (const candidate of [change.oldPath, change.path].filter(Boolean)) {
      const normalizedPath = candidate.replaceAll('\\', '/');
      if (!normalizedPath.startsWith(`${normalizedDirectory}/`)) continue;
      if (!normalizedPath.toLowerCase().endsWith('.sql')) continue;
      protectedChanges.push({ ...change, path: normalizedPath });
    }
  }

  if (protectedChanges.length === 0) return [];
  const errors = [];
  if (!maintenanceRequested) {
    for (const change of protectedChanges) {
      errors.push(`Baseline SQL is protected (${change.status}): ${change.path}`);
    }
    return errors;
  }

  const approvedBranches = maintenancePolicy.approvedBranches ?? [];
  if (!approvedBranches.includes(branch)) {
    return [`Baseline maintenance is not approved on branch ${branch || '<detached>'}`];
  }

  const allowedPaths = new Set(
    baselineSqlFiles.map((filename) => `${normalizedDirectory}/${filename}`),
  );
  for (const change of protectedChanges) {
    if (!allowedPaths.has(change.path)) {
      errors.push(`Baseline maintenance may edit only listed canonical files: ${change.path}`);
    }
  }
  return errors;
}

function evaluateSupabasePathChanges(changes, approvedPaths) {
  const approved = new Set(approvedPaths);
  const errors = [];
  for (const change of changes) {
    for (const candidate of [change.oldPath, change.path].filter(Boolean)) {
      if (!candidate.startsWith('supabase/') || !candidate.endsWith('.sql')) continue;
      const allowed = [...approved].some((prefix) => candidate.startsWith(`${prefix}/`));
      if (!allowed) errors.push(`SQL change outside approved Supabase paths: ${candidate}`);
    }
  }
  return errors;
}

function evaluateOneoffSafety(changes) {
  const errors = [];
  for (const change of changes) {
    if (change.status === 'A' && change.path?.startsWith('supabase/oneoff/')) {
      if (change.path.includes('migrations')) {
        errors.push(`Oneoff fixture must not live under migrations: ${change.path}`);
      }
    }
    if (change.path?.startsWith('supabase/migrations/') && change.path.includes('oneoff')) {
      errors.push(`Migration path must not reference oneoff: ${change.path}`);
    }
  }
  return errors;
}

function changedMigrations(base) {
  return changedPaths(base, 'supabase/migrations');
}

function migrationVersion(filePath) {
  const match = path.basename(filePath).match(MIGRATION_NAME);
  return match?.[1] ?? null;
}

function validateAllVersions(migrationsDirectory) {
  const errors = [];
  const versions = new Map();
  for (const file of readdirSync(migrationsDirectory).filter((name) => name.endsWith('.sql'))) {
    const version = migrationVersion(file);
    if (!version) {
      errors.push(`Invalid migration filename: ${file}`);
      continue;
    }
    const owner = versions.get(version);
    if (owner) errors.push(`Duplicate migration version ${version}: ${owner}, ${file}`);
    versions.set(version, file);
  }
  return errors;
}

/**
 * `forwardMigrationsAfterCutoff` names the migrations the local replay applies on top of
 * the baseline SQL: those authored after the baseline extraction cutoff but ALREADY
 * applied to Production. It is therefore exactly the window
 * `(baselineHistoryCoverageCutoff, immutableThrough]` — the manifest agrees, recording
 * both `forwardAfterCutoffCount` and `latestVersion: immutableThrough` independently.
 *
 * A migration newer than `immutableThrough` is PENDING and reaches the replay by a
 * different route entirely: prepush-gate.mjs computes it with listPendingLocalMigrations
 * and hands it to bootstrapFreshDatabase as `extraMigrationFilenames`.
 *
 * Listing a pending migration in both places makes the replay apply its SQL twice and
 * breaks the count parity check, because `expectedMigrationCount` sums the two lists
 * while the version is inserted ON CONFLICT DO NOTHING — one extra expected row that can
 * never appear. The failure is invisible to a plain `db:baseline-reset`, which passes no
 * extras and so still balances; it only surfaces under `db:prepush`, reported as an
 * off-by-one in schema_migrations with nothing to connect it to the migration's own SQL.
 * Hence this check, rather than leaving it to be rediscovered from that symptom.
 */
export function evaluateForwardMigrationRegistration({
  registered = [],
  migrationFilenames = [],
  immutableThrough,
  baselineHistoryCoverageCutoff,
}) {
  const errors = [];
  const versionOf = (filename) => filename.slice(0, 14);
  const onDisk = new Set(migrationFilenames);

  if (new Set(registered).size !== registered.length) {
    errors.push('forwardMigrationsAfterCutoff contains duplicate entries');
  }

  for (const filename of registered) {
    if (!onDisk.has(filename)) {
      errors.push(`forwardMigrationsAfterCutoff names a missing file: ${filename}`);
      continue;
    }
    const version = versionOf(filename);
    if (version > immutableThrough) {
      errors.push(
        `forwardMigrationsAfterCutoff must list only applied migrations, but ${filename} is newer than immutableThrough (${immutableThrough}); pending migrations reach the replay as extras and would be applied twice`,
      );
    } else if (version <= baselineHistoryCoverageCutoff) {
      errors.push(
        `forwardMigrationsAfterCutoff must list only migrations after the baseline cutoff, but ${filename} is already covered by the baseline (${baselineHistoryCoverageCutoff})`,
      );
    }
  }

  const registeredSet = new Set(registered);
  for (const filename of migrationFilenames) {
    if (!MIGRATION_NAME.test(filename)) continue;
    const version = versionOf(filename);
    const isApplied = version > baselineHistoryCoverageCutoff && version <= immutableThrough;
    if (isApplied && !registeredSet.has(filename)) {
      errors.push(`forwardMigrationsAfterCutoff is missing applied migration ${filename}`);
    }
  }

  return errors;
}

export function evaluateChanges({ changes, immutableThrough, newFiles }) {
  const errors = [];
  for (const change of changes) {
    for (const candidate of [change.oldPath, change.path].filter(Boolean)) {
      const version = migrationVersion(candidate);
      if (!version) continue;
      const mutatesExisting = change.status !== 'A';
      const backdatedAddition = change.status === 'A' && version <= immutableThrough;
      if (mutatesExisting && version <= immutableThrough) {
        errors.push(`Applied migration is immutable (${change.status}): ${candidate}`);
      } else if (backdatedAddition) {
        errors.push(`New migration must be newer than ${immutableThrough}: ${candidate}`);
      }
    }
  }

  for (const duplicate of findDuplicateDefinitions(newFiles)) {
    errors.push(
      `Repeated SQL object ${duplicate.object} in new migrations: ${duplicate.occurrences.join(', ')}`,
    );
  }
  return errors;
}

function main() {
  if (!existsSync(POLICY_PATH)) throw new Error('Missing supabase/migration-policy.json');
  const policy = JSON.parse(readFileSync(POLICY_PATH, 'utf8'));
  const migrationsDirectory = path.join(REPO_ROOT, policy.migrationsDirectory);
  const baseIndex = process.argv.indexOf('--base');
  const base = baseIndex >= 0 ? process.argv[baseIndex + 1] : '';
  const changeImmutableThrough = resolveChangeImmutableThrough(base, policy.immutableThrough);
  const migrationChanges = changedMigrations(base);
  const baselineChanges = changedPaths(base, 'supabase/baseline');
  const supabaseSqlChanges = changedPaths(base, 'supabase');
  const maintenancePolicy = policy.baselineMaintenance ?? {};
  const approvalEnvironmentVariable =
    maintenancePolicy.approvalEnvironmentVariable ?? 'BASELINE_MAINTENANCE';
  const approvalValue = maintenancePolicy.approvalValue ?? '1';
  const maintenanceRequested =
    process.env[approvalEnvironmentVariable] === approvalValue;
  const branch = resolveMaintenanceBranch({ env: process.env, readLocalBranch: () => git(['branch', '--show-current']) });
  const addedPaths = [
    ...new Set(migrationChanges.filter((item) => item.status === 'A').map((item) => item.path)),
  ];
  const newFiles = addedPaths
    .filter((filePath) => existsSync(path.join(REPO_ROOT, filePath)))
    .map((filePath) => ({
      name: filePath,
      sql: readFileSync(path.join(REPO_ROOT, filePath), 'utf8'),
    }));
  const errors = [
    ...validateAllVersions(migrationsDirectory),
    ...evaluateForwardMigrationRegistration({
      registered: policy.forwardMigrationsAfterCutoff ?? [],
      migrationFilenames: readdirSync(migrationsDirectory).filter((name) => name.endsWith('.sql')),
      immutableThrough: policy.immutableThrough,
      baselineHistoryCoverageCutoff: policy.baselineHistoryCoverageCutoff,
    }),
    ...evaluateChanges({
      changes: migrationChanges,
      immutableThrough: changeImmutableThrough,
      newFiles,
    }),
    ...evaluateBaselineChanges(baselineChanges, {
      maintenanceRequested,
      branch,
      baselineDirectory: policy.baselineDirectory,
      baselineSqlFiles: policy.baselineSqlFiles,
      maintenancePolicy,
    }),
    ...evaluateSupabasePathChanges(supabaseSqlChanges, policy.approvedSqlPaths ?? []),
    ...evaluateOneoffSafety(supabaseSqlChanges),
  ];

  if (errors.length > 0) {
    process.stderr.write(`Migration history check failed:\n- ${errors.join('\n- ')}\n`);
    process.exitCode = 1;
    return;
  }
  process.stdout.write(
    `Migration history check passed: ${newFiles.length} new migration(s), immutable through ${policy.immutableThrough}.\n`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
