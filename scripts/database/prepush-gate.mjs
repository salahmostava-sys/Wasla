#!/usr/bin/env node

import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { bootstrapFreshDatabase, loadPolicy } from '../baseline/bootstrap-fresh-db.mjs';
import {
  listLocalMigrations,
  listPendingLocalMigrations,
  parseCatalogQueryOutput,
  parseDryRunOutput,
  parseLintOutput,
  parseMigrationListOutput,
  resolvePendingMigrations,
  selectSqlTestsForPending,
  validateMigrationHistory,
} from './prepush-gate-lib.mjs';
import {
  classifyLintIssues,
  compareWaslaCatalogs,
  loadOwnershipManifest,
  summarizeCatalogDifferences,
} from './prepush-ownership.mjs';
import {
  attributePendingDifferences,
  parsePendingStatements,
} from './prepush-pending-attribution.mjs';
import { scanPendingMigrationRisk } from './prepush-sql-risk.mjs';
import {
  canonicalizeDriftDifference,
  loadDriftBaseline,
  MISSING_BASELINE_FAILURE,
  verifyDriftBaseline,
} from './drift-baseline.mjs';
import { calculateMigrationBatch } from './deploy-guard.mjs';
import { classifyPendingConflictAllowances } from './pending-conflict-allowance.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const CATALOG_SNAPSHOT_PATH = path.join(REPO_ROOT, 'scripts', 'baseline', 'catalog-snapshot.sql');
const GIT_EXECUTABLE =
  process.platform === 'win32'
    ? 'C:\\Program Files\\Git\\cmd\\git.exe'
    : '/usr/bin/git';
const SUPABASE_BIN =
  process.platform === 'win32'
    ? path.join(process.env.APPDATA ?? '', 'npm', 'supabase.cmd')
    : 'supabase';

function git(args) {
  return execFileSync(GIT_EXECUTABLE, args, { cwd: REPO_ROOT, encoding: 'utf8' }).trim();
}

const COMMAND_MAX_BUFFER = 16 * 1024 * 1024;

function runCommand(command, { cwd = REPO_ROOT, env = process.env, maxBuffer = COMMAND_MAX_BUFFER } = {}) {
  const [file, ...args] = command.split(' ');
  const result = spawnSync(file, args, {
    cwd,
    encoding: 'utf8',
    stdio: 'pipe',
    shell: process.platform === 'win32',
    env,
    maxBuffer,
  });
  return {
    ok: result.status === 0 && !result.error,
    status: result.status ?? 1,
    stdout: `${result.stdout ?? ''}`.trim(),
    stderr: `${result.stderr ?? ''}`.trim(),
    output: `${result.stdout ?? ''}${result.stderr ?? ''}${result.error ? `\n${result.error.message}` : ''}`.trim(),
  };
}

function runSupabase(args, { cwd = REPO_ROOT, allowFailure = false, maxBuffer } = {}) {
  const result = spawnSync(SUPABASE_BIN, args, {
    cwd,
    encoding: 'utf8',
    stdio: 'pipe',
    shell: process.platform === 'win32',
    ...(maxBuffer ? { maxBuffer } : {}),
  });
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`.trim();
  if (!allowFailure && result.status !== 0) {
    return { ok: false, output, status: result.status ?? 1, error: output };
  }
  return { ok: result.status === 0, output, status: result.status ?? 0, error: null };
}

function readLinkedProjectRef() {
  const projectRefPath = path.join(REPO_ROOT, 'supabase', '.temp', 'project-ref');
  if (!existsSync(projectRefPath)) return null;
  return readFileSync(projectRefPath, 'utf8').trim();
}

function readConfigProjectId() {
  const configPath = path.join(REPO_ROOT, 'supabase', 'config.toml');
  if (!existsSync(configPath)) return null;
  const match = readFileSync(configPath, 'utf8').match(/^project_id\s*=\s*"([^"]+)"/mu);
  return match?.[1] ?? null;
}

function readLinkedProjectName() {
  const linkedPath = path.join(REPO_ROOT, 'supabase', '.temp', 'linked-project.json');
  if (!existsSync(linkedPath)) return null;
  try {
    return JSON.parse(readFileSync(linkedPath, 'utf8')).name ?? null;
  } catch {
    return null;
  }
}

function verifyGitState(report) {
  report.git.branch = git(['rev-parse', '--abbrev-ref', 'HEAD']);
  report.git.sha = git(['rev-parse', 'HEAD']);
  report.git.shortSha = git(['rev-parse', '--short', 'HEAD']);
  report.git.status = git(['status', '--short']);
  if (report.git.status) {
    report.failures.push('Working tree is not clean');
  }
}

function verifyLinkedProject(policy, report) {
  const linkedRef = readLinkedProjectRef();
  const configRef = readConfigProjectId();
  report.linked.ref = linkedRef;
  report.linked.name = readLinkedProjectName();
  report.linked.expectedRef = policy.productionProjectRef;
  report.linked.configRef = configRef;

  if (!linkedRef) {
    report.failures.push('No linked Supabase project found (supabase/.temp/project-ref missing)');
    report.linked.verified = false;
    return;
  }
  if (linkedRef !== policy.productionProjectRef) {
    report.failures.push(
      `Linked project ref ${linkedRef} does not match expected production ref ${policy.productionProjectRef}`,
    );
  }
  if (configRef && configRef !== policy.productionProjectRef) {
    report.failures.push(
      `supabase/config.toml project_id ${configRef} does not match expected production ref ${policy.productionProjectRef}`,
    );
  }
  report.linked.verified =
    linkedRef === policy.productionProjectRef &&
    (!configRef || configRef === policy.productionProjectRef);
}

function verifyMigrationImmutability(policy, report) {
  const maintenance = policy.baselineMaintenance ?? {};
  const approvalEnvironmentVariable =
    maintenance.approvalEnvironmentVariable ?? 'BASELINE_MAINTENANCE';
  const approvalValue = maintenance.approvalValue ?? '1';
  const result = runCommand('npm run audit:migrations', {
    env: {
      ...process.env,
      [approvalEnvironmentVariable]: approvalValue,
    },
  });
  report.migrationImmutability.output = result.output;
  report.migrationImmutability.pass = result.ok;
  if (!result.ok) {
    report.failures.push('Migration immutability audit failed (npm run audit:migrations)');
  }
}

function verifyLinkedMigrationHistory(policy, report) {
  const migrationsDirectory = path.join(REPO_ROOT, policy.migrationsDirectory);
  const localMigrations = listLocalMigrations(migrationsDirectory);
  const localVersions = localMigrations.filter((item) => item.valid).map((item) => item.version);
  report.local.latest = localVersions.at(-1) ?? null;

  const listResult = runSupabase(['migration', 'list', '--linked'], { allowFailure: true });
  report.migrationHistory.raw = listResult.output;
  if (!listResult.ok) {
    report.migrationHistory.pass = false;
    report.migrationHistory.status = 'UNVERIFIED';
    report.failures.push(`supabase migration list --linked failed: ${listResult.output}`);
    return;
  }

  const rows = parseMigrationListOutput(listResult.output);
  const validation = validateMigrationHistory(rows, { localVersions });
  report.remote.latest = validation.remoteLatest;
  report.migrationHistory.pass = validation.ok;
  report.migrationHistory.errors = validation.errors;
  report.migrationHistory.pendingRemote = validation.pendingRemote;
  if (!validation.ok) {
    report.failures.push(...validation.errors);
  }
}

function verifyDryRun(policy, report) {
  const migrationsDirectory = path.join(REPO_ROOT, policy.migrationsDirectory);
  const localPending = listPendingLocalMigrations(migrationsDirectory, policy.immutableThrough);

  const dryRun = runSupabase(['db', 'push', '--linked', '--dry-run'], { allowFailure: true });
  report.dryRun.raw = dryRun.output;
  if (!dryRun.ok) {
    report.dryRun.pass = false;
    report.failures.push(`supabase db push --linked --dry-run failed: ${dryRun.output}`);
    report.pending.filenames = localPending;
    report.pending.files = localPending.map((filename) =>
      path.join(migrationsDirectory, filename),
    );
    return;
  }

  const parsed = parseDryRunOutput(dryRun.output);
  const resolved = resolvePendingMigrations({
    dryRunPending: parsed.pending,
    localPendingFilenames: localPending,
    migrationsDirectory,
  });
  report.dryRun.pass = resolved.consistent;
  report.pending.filenames = resolved.pendingFilenames ?? localPending;
  report.pending.files = resolved.pending ?? localPending.map((filename) =>
    path.join(migrationsDirectory, filename),
  );
  report.pending.upToDate = parsed.upToDate && localPending.length === 0;

  if (!resolved.consistent) {
    report.failures.push(...resolved.errors);
  }
}

function verifyDbLint(ownership, report) {
  const schemas = [...ownership.waslaOwnedSchemas].sort((a, b) => Number(a > b) - Number(a < b));
  if (schemas.length === 0) {
    report.dbLint.pass = false;
    report.dbLint.status = 'UNVERIFIED';
    report.failures.push('No Wasla-owned schemas were derived from the baseline registry');
    return;
  }
  const lint = runSupabase(
    ['db', 'lint', '--linked', '--schema', schemas.join(','), '--level', 'warning', '--fail-on', 'none'],
    { allowFailure: true },
  );
  report.dbLint.schemas = schemas;
  report.dbLint.raw = lint.output;
  if (!lint.ok) {
    report.dbLint.pass = false;
    report.dbLint.status = 'UNVERIFIED';
    report.failures.push(`supabase db lint --linked failed: ${lint.output}`);
    return;
  }

  const parsed = parseLintOutput(lint.output);
  const classified = classifyLintIssues(parsed.issues, ownership);
  report.dbLint.errors = classified.wasla.filter((item) => item.level === 'error');
  report.dbLint.warnings = classified.wasla.filter((item) => item.level === 'warning');
  report.dbLint.externalFindings = classified.external;
  report.dbLint.unknownFindings = classified.unknown;
  report.dbLint.pass = report.dbLint.errors.length === 0 && report.dbLint.unknownFindings.length === 0;
  if (report.dbLint.errors.length > 0) {
    report.failures.push(`Wasla-owned db lint reported ${report.dbLint.errors.length} error(s)`);
  }
  if (report.dbLint.unknownFindings.length > 0) {
    report.failures.push(`Db lint reported ${report.dbLint.unknownFindings.length} issue(s) with unknown ownership`);
  }
}

function verifyExternalLint(report) {
  const lint = runSupabase(
    ['db', 'lint', '--linked', '--schema', 'extensions', '--level', 'warning', '--fail-on', 'none'],
    { allowFailure: true },
  );
  report.externalLint.raw = lint.output;
  report.externalLint.status = lint.ok ? 'REPORTED' : 'UNVERIFIED';
  if (lint.ok) report.externalLint.findings = parseLintOutput(lint.output).issues;
}

function recordBaselineResult(report, baselineResult, baselinePath) {
  report.drift.baseline = {
    path: baselinePath,
    status: baselineResult.status,
    errors: baselineResult.errors ?? [],
    driftCount: baselineResult.driftCount ?? null,
    driftHash: baselineResult.driftHash ?? null,
    newDriftCount: baselineResult.newDriftCount ?? null,
    missingBaselineCount: baselineResult.missingBaselineCount ?? null,
  };
}

function verifyHistoricalDriftBaseline(policy, report, differences) {
  const baselinePath = policy.approvedHistoricalDriftBaseline;
  if (!baselinePath) {
    recordBaselineResult(report, { status: 'NOT CONFIGURED', errors: [] }, null);
    report.drift.newMaterialCount = differences.length;
    if (differences.length > 0) report.failures.push(MISSING_BASELINE_FAILURE);
    return;
  }

  const loaded = loadDriftBaseline({ repoRoot: REPO_ROOT, relativePath: baselinePath });
  if (loaded.status !== 'LOADED') {
    recordBaselineResult(report, loaded, baselinePath);
    report.drift.newMaterialCount = differences.length;
    if (loaded.errors.length > 0) report.failures.push(...loaded.errors);
    else if (differences.length > 0) report.failures.push(MISSING_BASELINE_FAILURE);
    return;
  }

  const verification = verifyDriftBaseline({
    baseline: loaded.baseline,
    projectRef: report.linked.ref,
    baselineThroughMigration: policy.immutableThrough,
    differences,
  });
  recordBaselineResult(report, {
    status: verification.ok ? 'MATCH' : 'MISMATCH',
    errors: verification.errors,
    driftCount: verification.driftCount,
    driftHash: verification.driftHash,
    newDriftCount: verification.newDriftCount,
    missingBaselineCount: verification.missingBaselineCount,
  }, baselinePath);
  report.drift.newMaterialCount = verification.newDriftCount;
  if (!verification.ok) report.failures.push(`DRIFT BASELINE MISMATCH: ${verification.errors.join(' ')}`);
}

export function classifyAppliedStateDifferences({ policy, differences }) {
  const exceptions = Array.isArray(policy?.appliedStateExceptions)
    ? policy.appliedStateExceptions
    : [];
  const accepted = [];
  const unexplained = [];

  for (const difference of differences) {
    const canonical = canonicalizeDriftDifference(difference);
    const exception = exceptions.find((candidate) => {
      if (candidate?.classification !== 'EXPECTED_T4_APPLIED_STATE') return false;
      if (String(candidate.throughMigration ?? '') > String(policy?.immutableThrough ?? '')) return false;
      return ['section', 'id', 'kind', 'field', 'local_fingerprint', 'remote_fingerprint']
        .every((field) => candidate[field] === canonical[field]);
    });
    if (exception) {
      accepted.push({
        ...canonical,
        classification: exception.classification,
        reason: exception.reason,
      });
    } else {
      unexplained.push(difference);
    }
  }

  return { accepted, unexplained };
}

function verifyDrift(policy, ownership, report) {
  if (!report.localReplay.catalog) {
    report.drift.status = 'UNVERIFIED';
    report.failures.push('Cannot verify remote drift because isolated local replay did not produce a catalog');
    return;
  }

  const query = runSupabase(
    ['db', 'query', '--linked', '--file', CATALOG_SNAPSHOT_PATH, '--output-format', 'json'],
    {
      allowFailure: true,
      maxBuffer: 8 * 1024 * 1024,
    },
  );
  report.drift.raw = query.output;
  if (!query.ok) {
    report.drift.status = 'UNVERIFIED';
    report.failures.push(`Remote catalog query failed: ${query.output}`);
    return;
  }

  try {
    const remoteCatalog = parseCatalogQueryOutput(query.output);
    const comparison = compareWaslaCatalogs(report.localReplay.catalog, remoteCatalog, ownership);

    // Production does not contain the pending migrations yet, so some of these
    // differences are the migrations' own intended effect rather than drift.
    // Attribute them object-by-object; anything that cannot be proven stays in
    // `material` and keeps failing the gate.
    const pendingEffects = report.localReplay.preCatalog
      ? compareWaslaCatalogs(report.localReplay.catalog, report.localReplay.preCatalog, ownership).material
      : [];
    // What Production already differs on WITHOUT the pending migrations. Used to
    // decide, with the comparator's own semantics, whether Production genuinely
    // drifted on an object the pending SQL touches.
    const preStateDrift = report.localReplay.preCatalog
      ? compareWaslaCatalogs(report.localReplay.preCatalog, remoteCatalog, ownership).material
      : null;
    const pendingStatements = report.pending.files.flatMap((file) =>
      parsePendingStatements(readFileSync(file, 'utf8')),
    );
    const attribution = attributePendingDifferences({
      materialDifferences: comparison.material,
      pendingEffects,
      pendingStatements,
      preStateDrift,
    });
    report.drift.preExistingCount = preStateDrift?.length ?? null;

    // Conflicts are objects the pending SQL touches where Production does NOT
    // hold the pre-migration value. They are drift, not expected effect.
    const appliedState = classifyAppliedStateDifferences({
      policy,
      differences: attribution.unexplained,
    });
    const pendingBatch = calculateMigrationBatch({
      repoRoot: REPO_ROOT,
      pendingFilePaths: report.pending.files,
    });
    const pendingConflictAllowances = classifyPendingConflictAllowances({
      policy,
      projectRef: report.linked.ref,
      immutableThrough: policy.immutableThrough,
      pendingBatch,
      conflicts: attribution.conflicts,
      historicalDifferences: preStateDrift ?? [],
    });
    const unexplained = [...appliedState.unexplained, ...attribution.conflicts];

    report.drift.expectedPending = attribution.expected;
    report.drift.pendingConflicts = attribution.conflicts;
    report.drift.approvedPendingConflicts = pendingConflictAllowances.approved;
    report.drift.unapprovedPendingConflicts = pendingConflictAllowances.unapproved;
    report.drift.pendingBatch = pendingBatch;
    report.drift.appliedState = appliedState.accepted;
    report.drift.expectedPendingSummary = summarizeCatalogDifferences(attribution.expected);
    report.drift.differences = unexplained;
    report.drift.baselineDifferences = appliedState.unexplained;
    report.drift.normalized = comparison.normalized;
    report.drift.external = comparison.external;
    report.drift.unknown = comparison.unknown;
    report.drift.materialSummary = summarizeCatalogDifferences(unexplained);
    report.drift.normalizedSummary = summarizeCatalogDifferences(comparison.normalized);
    report.drift.externalSummary = summarizeCatalogDifferences(comparison.external);
    report.drift.unknownSummary = summarizeCatalogDifferences(comparison.unknown);
    report.drift.status = comparison.unknown.length > 0
      ? 'UNVERIFIED'
      : attribution.conflicts.length > 0
        ? 'FOUND'
        : appliedState.unexplained.length > 0
          ? 'FOUND'
          : 'NONE';
    if (comparison.unknown.length > 0) report.failures.push(`Catalog contains ${comparison.unknown.length} object(s) with unknown ownership`);
    if (pendingConflictAllowances.unapproved.length > 0) {
      report.failures.push(
        `T4 migration conflicts detected (${pendingConflictAllowances.unapproved.length} unapproved); ` +
        'historical drift baselines cannot authorize conflicts.',
      );
    }
    verifyHistoricalDriftBaseline(policy, report, appliedState.unexplained);
  } catch (error) {
    report.drift.status = 'UNVERIFIED';
    report.failures.push(`Remote catalog query returned an unusable response: ${error.message}`);
  }
}

function verifySqlRisk(report) {
  if (report.pending.files.length === 0) {
    report.risk.level = 'LOW';
    report.risk.findings = [];
    return;
  }

  const risk = scanPendingMigrationRisk(report.pending.files);
  report.risk.level = risk.overall;
  report.risk.findings = risk.findings;
  if (risk.overall === 'HIGH') {
    report.reviewRequired = true;
  }
}

async function verifyLocalReplay(policy, report) {
  const sqlTests =
    report.pending.filenames.length > 0
      ? selectSqlTestsForPending(report.pending.filenames)
      : null;

  try {
    const result = await bootstrapFreshDatabase({
      repoRoot: REPO_ROOT,
      extraMigrationFilenames: report.pending.filenames,
      sqlTestFilter: sqlTests,
    });
    if (result.skipped) {
      report.localReplay.pass = false;
      report.localReplay.status = 'SKIPPED';
      report.failures.push(`Local replay skipped: ${result.reason}`);
      return;
    }
    report.localReplay.pass = true;
    report.localReplay.status = 'PASS';
    report.localReplay.pgTapPassed = result.pgTapPassed;
    report.localReplay.forwardMigrationVersions = result.forwardMigrationVersions ?? [];
    report.localReplay.extraMigrationVersions = result.extraMigrationVersions ?? [];
    report.localReplay.catalog = result.catalog;

    // Replay again WITHOUT the pending migrations to obtain the state Production
    // is expected to be in right now. Diffing the two local catalogs yields what
    // the pending SQL actually does to a database — observed, not parsed — which
    // is what lets drift caused by an unpushed migration be told apart from
    // unexplained Production drift.
    if (report.pending.filenames.length > 0) {
      const preState = await bootstrapFreshDatabase({
        repoRoot: REPO_ROOT,
        extraMigrationFilenames: [],
        // The pre-state replay exists only to capture a catalog; the pgTAP
        // suites already ran against the post-state replay above.
        sqlTestFilter: [],
      });
      report.localReplay.preCatalog = preState.catalog;
    }
  } catch (error) {
    report.localReplay.pass = false;
    report.localReplay.status = 'FAIL';
    report.localReplay.error = error.message;
    report.failures.push(`Local baseline replay failed: ${error.message}`);
  }
}

function verifyAppTests(report) {
  if (report.pending.filenames.length === 0) {
    report.appTests.status = 'NOT REQUIRED';
    report.appTests.pass = true;
    return;
  }

  const steps = [
    { name: 'typecheck', command: 'npm run typecheck -w frontend' },
    { name: 'server tests', command: 'npm run test:server' },
    { name: 'frontend tests', command: 'npm run test -w frontend' },
  ];
  const failures = [];

  for (const step of steps) {
    const result = runCommand(step.command);
    report.appTests.steps.push({ name: step.name, pass: result.ok, output: result.output });
    if (!result.ok) failures.push(`${step.name} failed`);
  }

  report.appTests.pass = failures.length === 0;
  report.appTests.status = failures.length === 0 ? 'PASS' : 'FAIL';
  if (failures.length > 0) {
    report.failures.push(...failures.map((item) => `Application regression check: ${item}`));
  }
}

function buildRecommendation(report) {
  if (report.reviewRequired) return 'HUMAN REVIEW REQUIRED';
  if (report.failures.length > 0) return 'DO NOT PUSH';
  if (report.pending.filenames.length === 0) return 'SAFE TO PUSH (no pending migrations)';
  return 'SAFE TO PUSH';
}

function printReport(report) {
  const approvedConflictCount = (report.drift.approvedPendingConflicts ?? []).length;
  const unapprovedConflictCount = (report.drift.unapprovedPendingConflicts ?? []).length;
  const lines = [
    '',
    '=== SUPABASE PRE-PUSH GATE REPORT ===',
    '',
    `GIT BRANCH: ${report.git.branch}`,
    `GIT SHA: ${report.git.shortSha}`,
    `WORKING TREE: ${report.git.status ? 'DIRTY' : 'CLEAN'}`,
    '',
    `PRODUCTION PROJECT: ${report.linked.name ?? 'unknown'} (${report.linked.ref ?? 'not linked'})`,
    `EXPECTED PROJECT REF: ${report.linked.expectedRef}`,
    `LINKED PROJECT VERIFIED: ${report.linked.verified ? 'YES' : 'NO'}`,
    `WASLA-OWNED SCHEMAS: ${report.ownership.waslaOwnedSchemas.join(', ') || '(none)'}`,
    `PLATFORM/EXTENSION SCHEMAS: ${report.ownership.platformManagedSchemas.join(', ') || '(none)'}`,
    '',
    `REMOTE LATEST: ${report.remote.latest ?? 'UNVERIFIED'}`,
    `LOCAL LATEST: ${report.local.latest ?? 'unknown'}`,
    '',
    'PENDING MIGRATIONS:',
    ...(report.pending.filenames.length > 0
      ? report.pending.filenames.map((item) => `  - ${item}`)
      : ['  (none)']),
    ...(report.drift.pendingBatch?.digest
      ? [
          `PENDING MIGRATION BATCH DIGEST: ${report.drift.pendingBatch.digest}`,
          `PENDING MIGRATION VERSIONS: ${report.drift.pendingBatch.versions.join(',') || 'none'}`,
        ]
      : []),
    '',
    `MIGRATION IMMUTABILITY: ${report.migrationImmutability.pass ? 'PASS' : 'FAIL'}`,
    `MIGRATION HISTORY: ${report.migrationHistory.pass ? 'PASS' : report.migrationHistory.status ?? 'FAIL'}`,
    `WASLA DB LINT: ${report.dbLint.pass ? 'PASS' : report.dbLint.status ?? 'FAIL'}`,
    ...(report.dbLint.warnings.length > 0
      ? ['WASLA DB LINT WARNINGS:', ...report.dbLint.warnings.map((item) => `  - ${item.message}`)]
      : []),
    `EXTERNAL LINT: ${report.externalLint.status}`,
    ...(report.externalLint.findings.length > 0
      ? [
          'EXTERNAL LINT FINDINGS:',
          ...report.externalLint.findings.map(
            (item) => `  - [${item.level}] ${item.function ?? 'unknown'}: ${item.message}`,
          ),
        ]
      : []),
    `LOCAL REPLAY: ${report.localReplay.status ?? (report.localReplay.pass ? 'PASS' : 'FAIL')}`,
    `LOCAL FORWARD MIGRATIONS APPLIED: ${report.localReplay.forwardMigrationVersions?.join(', ') || '(unverified)'}`,
    `SQL/RLS TESTS: ${report.localReplay.pass ? 'PASS' : report.localReplay.status ?? 'FAIL'}`,
    `APP TESTS: ${report.appTests.status}`,
    `DRIFT: ${report.drift.status}`,
    `PLATFORM-MANAGED DIFFERENCES: ${report.drift.external.length}`,
    `NORMALIZED NON-SEMANTIC: ${report.drift.normalized.length}`,
    `EXPECTED PENDING MIGRATION DIFF: ${(report.drift.expectedPending ?? []).length}`,
    `PENDING MIGRATION CONFLICTS: ${(report.drift.pendingConflicts ?? []).length}`,
    `APPROVED PENDING MIGRATION CONFLICTS: ${(report.drift.approvedPendingConflicts ?? []).length}`,
    `UNAPPROVED PENDING MIGRATION CONFLICTS: ${(report.drift.unapprovedPendingConflicts ?? []).length}`,
    `EXPECTED APPLIED MIGRATION STATE: ${(report.drift.appliedState ?? []).length}`,
    ...(report.drift.preExistingCount != null
      ? [`PRE-EXISTING PRODUCTION DRIFT (without pending migrations): ${report.drift.preExistingCount}`]
      : []),
    `WASLA MATERIAL DRIFT: ${report.drift.differences.length}`,
    `KNOWN HISTORICAL DRIFT: ${report.drift.baselineDifferences.length}`,
    `DRIFT BASELINE: ${report.drift.baseline.status}`,
    ...(report.drift.baseline.driftCount != null
      ? [`DRIFT BASELINE COUNT: ${report.drift.baseline.driftCount}`]
      : []),
    ...(report.drift.baseline.driftHash
      ? [`DRIFT BASELINE HASH: ${report.drift.baseline.driftHash}`]
      : []),
    `NEW MATERIAL DRIFT: ${report.drift.newMaterialCount}`,
    `UNKNOWN DRIFT: ${report.drift.unknown.length}`,
    ...((report.drift.expectedPending ?? []).length > 0
      ? [
          'EXPECTED PENDING MIGRATION DIFF BY SECTION:',
          ...Object.entries(report.drift.expectedPendingSummary?.bySection ?? {}).map(
            ([section, count]) => `  - ${section}: ${count}`,
          ),
          'ATTRIBUTED PENDING OBJECTS:',
          ...report.drift.expectedPending.map(
            (item) =>
              `  - [${item.attribution}] ${item.section}:${item.id}${item.field ? `.${item.field}` : ''} (${item.kind})`,
          ),
        ]
      : []),
    ...((report.drift.pendingConflicts ?? []).length > 0
      ? [
          `KNOWN PENDING CONFLICT: ${approvedConflictCount === 1 && unapprovedConflictCount === 0 ? 'APPROVED FOR EXACT RELEASE' : 'REQUIRES REVIEW'}`,
          'PENDING MIGRATION CONFLICTS (Production drifted on an object the migration touches):',
          ...report.drift.pendingConflicts.map(
            (item) => `  - ${item.section}:${item.id}${item.field ? `.${item.field}` : ''} — ${item.evidence}`,
          ),
          ...(report.drift.approvedPendingConflicts ?? []).length > 0
            ? [
                'APPROVED CONFLICT RELEASE BINDINGS:',
                ...report.drift.approvedPendingConflicts.map(
                  (item) => [
                    `  - ${item.section}:${item.id}.${item.field} -> ${item.targetMigration} (batch ${item.batchDigest})`,
                    `    historical=${item.historicalBoundaryFingerprint} ` +
                    `actual=${item.actualBeforeFingerprint} future=${item.futureAfterFingerprint}`,
                  ].join('\n'),
                ),
              ]
            : [],
        ]
      : []),
    ...(Object.keys(report.drift.materialSummary?.bySection ?? {}).length > 0
      ? [
          'WASLA MATERIAL DRIFT BY SECTION:',
          ...Object.entries(report.drift.materialSummary.bySection).map(
            ([section, count]) => `  - ${section}: ${count}`,
          ),
          'TOP MATERIAL OBJECTS:',
          ...report.drift.materialSummary.topObjects.slice(0, 10).map(
            (item) => `  - ${item.object} (${item.count})`,
          ),
        ]
      : []),
    ...(report.drift.materialSummary?.grants?.length > 0
      ? [
          'MATERIAL GRANTS BY SCHEMA / GRANTEE / PRIVILEGE / SIDE:',
          ...report.drift.materialSummary.grants.map(
            (item) => `  - ${item.schema} / ${item.grantee} / ${item.privilege} / ${item.side}: ${item.count}`,
          ),
        ]
      : []),
    `RISK LEVEL: ${report.risk.level}`,
    '',
    `RECOMMENDATION: ${report.recommendation}`,
    '',
    ...(report.failures.length > 0
      ? ['FAILURES:', ...report.failures.map((item) => `  - ${item}`), '']
      : []),
    ...(report.risk.findings.length > 0
      ? [
          'RISK FINDINGS:',
          ...report.risk.findings.map(
            (item) => `  - [${item.level}] ${item.filename} #${item.statementIndex}: ${item.label}`,
          ),
          '',
        ]
      : []),
    'NO PRODUCTION DATABASE CHANGES WERE PERFORMED.',
    '',
  ];
  process.stdout.write(`${lines.join('\n')}\n`);
}

function createReport() {
  return {
    git: {},
    linked: {},
    local: {},
    remote: {},
    ownership: { waslaOwnedSchemas: [], platformManagedSchemas: [] },
    pending: { filenames: [], files: [], upToDate: true },
    migrationImmutability: { pass: false, output: '' },
    migrationHistory: { pass: false, errors: [], pendingRemote: [], status: 'FAIL' },
    dryRun: { pass: false, raw: '' },
    dbLint: { pass: false, errors: [], warnings: [], externalFindings: [], unknownFindings: [], status: 'FAIL', raw: '' },
    externalLint: { status: 'NOT RUN', findings: [], raw: '' },
    drift: {
      status: 'UNVERIFIED',
      raw: '',
      differences: [],
      normalized: [],
      external: [],
      unknown: [],
      expectedPending: [],
      pendingConflicts: [],
      approvedPendingConflicts: [],
      unapprovedPendingConflicts: [],
      pendingBatch: { versions: [], digest: null, files: [] },
      appliedState: [],
      baselineDifferences: [],
      newMaterialCount: 0,
      baseline: {
        status: 'UNVERIFIED', path: null, errors: [], driftCount: null, driftHash: null,
        newDriftCount: null, missingBaselineCount: null,
      },
    },
    risk: { level: 'LOW', findings: [] },
    localReplay: { pass: false, status: 'FAIL' },
    appTests: { pass: true, status: 'NOT REQUIRED', steps: [] },
    failures: [],
    reviewRequired: false,
    recommendation: 'DO NOT PUSH',
  };
}

export async function runPrepushGate({ allowHighRisk = false } = {}) {
  const policy = loadPolicy(REPO_ROOT);
  const ownership = loadOwnershipManifest(REPO_ROOT);
  const report = createReport();
  report.ownership.waslaOwnedSchemas = [...ownership.waslaOwnedSchemas].sort((a, b) => Number(a > b) - Number(a < b));
  report.ownership.platformManagedSchemas = [...ownership.platformManagedSchemas].sort((a, b) => Number(a > b) - Number(a < b));

  verifyGitState(report);
  verifyLinkedProject(policy, report);
  verifyMigrationImmutability(policy, report);

  report.pending.filenames = listPendingLocalMigrations(
    path.join(REPO_ROOT, policy.migrationsDirectory),
    policy.immutableThrough,
  );
  report.pending.files = report.pending.filenames.map((filename) =>
    path.join(REPO_ROOT, policy.migrationsDirectory, filename),
  );

  verifyLinkedMigrationHistory(policy, report);
  verifyDryRun(policy, report);
  verifyDbLint(ownership, report);
  verifyExternalLint(report);
  verifySqlRisk(report);
  await verifyLocalReplay(policy, report);
  verifyDrift(policy, ownership, report);
  verifyAppTests(report);

  report.recommendation = buildRecommendation(report);
  printReport(report);

  const exitCode = determinePrepushExitCode(report, { allowHighRisk });
  return { report, exitCode };
}

export function determinePrepushExitCode(report, { allowHighRisk = false } = {}) {
  return report.failures.length > 0 || (report.reviewRequired && !allowHighRisk) || !report.linked.verified ? 1 : 0;
}

async function main() {
  const { exitCode } = await runPrepushGate();
  process.exitCode = exitCode;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    process.stderr.write(`${error.stack ?? error.message}\n`);
    process.exitCode = 1;
  });
}
