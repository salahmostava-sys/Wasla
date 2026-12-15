#!/usr/bin/env node

import { randomBytes, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { resolveBackupFile } from './deploy-guard.mjs';
import { classifyRestoreErrors } from './schema-only-recovery.mjs';

const POSTGRES_IMAGE = 'public.ecr.aws/supabase/postgres:17.6.1.143';
const WINDOWS_DOCKER_BIN = path.join(
  process.env.LOCALAPPDATA ?? 'C:\\Users\\Public\\AppData\\Local',
  'Programs', 'DockerDesktop', 'resources', 'bin', 'docker.exe',
);
const DOCKER_BIN = process.platform === 'win32'
  ? (existsSync(WINDOWS_DOCKER_BIN) ? WINDOWS_DOCKER_BIN : 'docker.exe')
  : '/usr/bin/docker';
const PLATFORM_EXTENSIONS = new Map([
  ['pg_cron', 'pg_catalog'],
  ['hypopg', 'extensions'],
  ['index_advisor', 'extensions'],
  ['pg_stat_statements', 'extensions'],
  ['pgcrypto', 'extensions'],
  ['supabase_vault', 'vault'],
  ['uuid-ossp', 'extensions'],
]);

export const APPLICATION_OWNED_RELATIONS = Object.freeze([
  'public.employees',
  'public.salary_records',
  'public.attendance',
  'public.daily_orders',
  'public.advances',
  'public.profiles',
  'public.user_permissions',
  'public.telegram_settings',
  'public.telegram_notification_logs',
  'public.telegram_rider_requests',
  'public.telegram_violation_acknowledgements',
  'public.telegram_bot_activity',
  'public.telegram_pending_fuel_imports',
]);
const REQUIRED_DATA_RELATIONS = new Set([
  'public.employees',
  'public.salary_records',
  'public.attendance',
  'public.daily_orders',
  'public.profiles',
  'public.user_permissions',
]);

function docker(args, input) {
  const result = spawnSync(DOCKER_BIN, args, {
    encoding: input === undefined ? 'utf8' : undefined,
    input,
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  if (result.error) throw result.error;
  return {
    ok: result.status === 0,
    stdout: Buffer.isBuffer(result.stdout) ? result.stdout.toString('utf8') : `${result.stdout ?? ''}`,
    stderr: Buffer.isBuffer(result.stderr) ? result.stderr.toString('utf8') : `${result.stderr ?? ''}`,
  };
}

function waitForPostgres(container) {
  const delay = new Int32Array(new SharedArrayBuffer(4));
  for (let attempt = 0; attempt < 120; attempt += 1) {
    const ready = docker(['exec', container, 'pg_isready', '-U', 'postgres', '-d', 'postgres']).ok;
    const logs = docker(['logs', container]);
    const logText = `${logs.stdout}\n${logs.stderr}`;
    const finalStartup = /PostgreSQL init process complete|database system is ready to accept connections[\s\S]*database system is ready to accept connections/iu.test(logText);
    if (ready && finalStartup) return;
    Atomics.wait(delay, 0, 0, 250);
  }
  throw new Error('Disposable Postgres did not become ready within 30 seconds.');
}

function psql(container, input, stopOnError = false) {
  return docker([
    'exec', '-i', container, 'psql', '-U', 'postgres', '-d', 'postgres',
    '-X', '-q', '-v', `ON_ERROR_STOP=${stopOnError ? '1' : '0'}`,
  ], input);
}

function psqlQuery(container, sql) {
  return docker([
    'exec', '-i', container, 'psql', '-U', 'postgres', '-d', 'postgres',
    '-X', '-qAt', '-v', 'ON_ERROR_STOP=1',
  ], sql);
}

function classifyPlatformExtensions(container, managedGaps) {
  const result = psqlQuery(container, 'SELECT extname FROM pg_extension ORDER BY extname;\n');
  if (!result.ok) throw new Error('Could not inspect extensions in the validation image.');
  const installed = new Set(result.stdout.trim().split(/\r?\n/u).filter(Boolean));
  return managedGaps.map((gap) => ({
    ...gap,
    kind: installed.has(gap.relation)
      ? 'PLATFORM_EXTENSION_PREPROVISIONED'
      : 'PLATFORM_EXTENSION_UNAVAILABLE_EXPECTED',
  }));
}

function precreateSchemas(container) {
  const result = psql(container, 'CREATE SCHEMA IF NOT EXISTS vault;\nCREATE SCHEMA IF NOT EXISTS private;\nCREATE SCHEMA IF NOT EXISTS app_archive;\n', true);
  if (!result.ok) throw new Error('Disposable restore could not prepare application validation schemas.');
}

function omitPlatformExtensionBootstrap(content) {
  const managedGaps = [];
  const sql = content.toString('utf8').replace(
    /CREATE\s+EXTENSION\s+IF\s+NOT\s+EXISTS\s+"([A-Za-z0-9_-]+)"\s+WITH\s+SCHEMA\s+"([A-Za-z0-9_]+)"\s*;/giu,
    (_statement, extension, schema) => {
      if (PLATFORM_EXTENSIONS.get(extension) !== schema) {
        throw new Error(`Backup requests an unapproved platform extension: ${extension}`);
      }
      managedGaps.push({
        classification: 'SUPABASE_MANAGED_EXPECTED_GAP',
        phase: 'schema',
        schema,
        relation: extension,
        kind: 'PLATFORM_EXTENSION_PENDING_CLASSIFICATION',
      });
      return `-- platform-managed extension ${extension} is supplied by the validation image`;
    },
  );
  return { sql, managedGaps };
}

function relationFromCopy(line) {
  const match = line.match(/^COPY\s+((?:"[^"]+"|[A-Za-z_][A-Za-z0-9_$]*)\s*\.\s*(?:"[^"]+"|[A-Za-z_][A-Za-z0-9_$]*))/iu);
  return match?.[1]?.replaceAll('"', '').replaceAll(' ', '').toLowerCase() ?? null;
}

function copyBlocks(sql) {
  const lines = sql.split(/\r?\n/u);
  const blocks = [];
  for (let index = 0; index < lines.length; index += 1) {
    if (!/^COPY\s+/iu.test(lines[index])) continue;
    const relation = relationFromCopy(lines[index]);
    const start = index;
    while (index < lines.length && lines[index] !== '\\.') index += 1;
    if (index >= lines.length) throw new Error(`Backup data COPY block is unterminated for ${relation ?? 'unknown relation'}.`);
    blocks.push({ relation, sql: `${lines.slice(start, index + 1).join('\n')}\n` });
  }
  return blocks;
}

function errorRecords(result, relation, phase) {
  const output = `${result.stdout}\n${result.stderr}`;
  const records = [...output.matchAll(/^ERROR:(.+)$/gimu)].map((match) => ({
    phase,
    schema: relation?.split('.')[0] ?? schemaFromMessage(match[1]),
    relation: relation?.split('.')[1] ?? relationFromMessage(match[1]),
    message: match[1].trimStart().slice(0, 240),
  }));
  if (!result.ok && records.length === 0) records.push({ phase, schema: null, relation: null, message: 'restore command failed without a classified error' });
  return records;
}

function schemaFromMessage(message) {
  return message.match(/schema\s+"([^"]+)"/iu)?.[1]?.toLowerCase()
    ?? message.match(/relation\s+"([^"]+)"/iu)?.[1]?.split('.')[0]?.toLowerCase()
    ?? null;
}

function relationFromMessage(message) {
  const match = message.match(/relation\s+"([^"]+)"/iu);
  return match?.[1]?.replaceAll('"', '').toLowerCase() ?? null;
}

function quotedRelation(relation) {
  return relation.split('.').map((part) => `"${part.replaceAll('"', '""')}"`).join('.');
}

function restoredRelation(container, relation) {
  const result = psqlQuery(container, `SELECT to_regclass('${relation}') IS NOT NULL;\nSELECT count(*) FROM ${quotedRelation(relation)};\n`);
  const lines = result.stdout.trim().split(/\r?\n/u).filter(Boolean);
  if (!result.ok || lines[0] !== 't' || !/^\d+$/u.test(lines[1] ?? '')) {
    return { relation, present: false, rowCount: null };
  }
  return { relation, present: true, rowCount: Number(lines[1]) };
}

function summarizeApplicationState(container) {
  const restored = APPLICATION_OWNED_RELATIONS.map((relation) => restoredRelation(container, relation));
  const missing = restored.filter((entry) => !entry.present).map((entry) => entry.relation);
  return {
    coreSchema: missing.length === 0,
    businessData: missing.length === 0 && restored
      .filter((entry) => REQUIRED_DATA_RELATIONS.has(entry.relation))
      .every((entry) => (entry.rowCount ?? 0) > 0),
    restoredRelations: restored.map(({ relation, present, rowCount }) => ({ relation, present, rowCount })),
    missingRelations: missing,
  };
}

function checkedBackupFiles(repoRoot, backupPaths) {
  const errors = [];
  const files = backupPaths.map((relativePath) => {
    const resolved = resolveBackupFile(repoRoot, relativePath, errors);
    return resolved ? { path: relativePath, content: readFileSync(resolved) } : null;
  });
  if (errors.length > 0) throw new Error(errors.join('\n'));
  return files;
}

function errorKind(message) {
  if (/relation .* does not exist/iu.test(message)) return 'RELATION_MISSING';
  if (/schema .* does not exist/iu.test(message)) return 'SCHEMA_MISSING';
  if (/foreign key/iu.test(message)) return 'FOREIGN_KEY';
  if (/invalid input syntax/iu.test(message)) return 'INVALID_INPUT';
  if (/permission denied/iu.test(message)) return 'PERMISSION';
  return 'OTHER';
}

function safeErrorDetails(errors) {
  return errors.map(({ classification, phase, schema, relation, message }) => ({
    classification,
    phase,
    schema,
    relation,
    kind: errorKind(message),
  }));
}

export function validateApplicationBackup({
  repoRoot,
  schemaPath,
  dataPath,
  sourceProjectRef,
  expectedProjectRef,
}) {
  if (sourceProjectRef !== expectedProjectRef) throw new Error('Backup source project does not match the Production project.');
  const [schemaFile, dataFile] = checkedBackupFiles(repoRoot, [schemaPath, dataPath]);
  const container = `wasla-app-restore-${randomUUID()}`;
  const errors = [];
  let started = false;
  try {
    const startedResult = docker([
      'run', '--rm', '--detach', '--network', 'none', '--name', container,
      '--env', `POSTGRES_PASSWORD=${randomBytes(24).toString('hex')}`,
      POSTGRES_IMAGE,
    ]);
    if (!startedResult.ok) throw new Error('Disposable application restore container could not start.');
    started = true;
    waitForPostgres(container);
    precreateSchemas(container);
    const adjustedSchema = omitPlatformExtensionBootstrap(schemaFile.content);
    adjustedSchema.managedGaps = classifyPlatformExtensions(container, adjustedSchema.managedGaps);
    const schemaResult = psql(container, adjustedSchema.sql);
    errors.push(...errorRecords(schemaResult, null, 'schema'));
    for (const block of copyBlocks(dataFile.content.toString('utf8'))) {
      const copySql = `SET session_replication_role = replica;\n${block.sql}SET session_replication_role = origin;\n`;
      const result = psql(container, copySql);
      errors.push(...errorRecords(result, block.relation, 'data'));
    }
    const classified = classifyRestoreErrors(errors);
    const state = summarizeApplicationState(container);
    for (const relation of state.missingRelations) {
      classified.applicationFailures.push({ phase: 'validation', schema: relation.split('.')[0], relation: relation.split('.')[1], message: 'required application relation is missing' });
    }
    const appPass = state.coreSchema && state.businessData && classified.applicationFailures.length === 0;
    return {
      status: appPass && classified.unknownFailures.length === 0 ? 'passed' : 'failed',
      coreSchema: state.coreSchema,
      businessData: state.businessData,
      restoredRelations: state.restoredRelations,
      managedGaps: [...adjustedSchema.managedGaps, ...safeErrorDetails(classified.managedGaps)],
      applicationFailures: classified.applicationFailures.length,
      unknownErrors: classified.unknownFailures.length,
      applicationFailureDetails: safeErrorDetails(classified.applicationFailures),
      unknownFailureDetails: safeErrorDetails(classified.unknownFailures),
      migrationHistoryIncluded: false,
      validationEnvironment: 'network-isolated disposable Supabase-compatible Postgres',
    };
  } finally {
    if (started) docker(['rm', '-f', container]);
  }
}
