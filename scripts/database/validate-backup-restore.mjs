#!/usr/bin/env node

import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { resolveBackupFile } from './deploy-guard.mjs';
import {
  RESTORE_SCHEMA_VERSION,
  RESTORE_WORKFLOW,
  restoreArtifactSignature,
  restoreKeyPath,
} from './restore-evidence.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const POSTGRES_IMAGE = 'public.ecr.aws/supabase/postgres:17.6.1.143';
const WINDOWS_DOCKER_BIN = path.join(
  process.env.LOCALAPPDATA ?? 'C:\\Users\\Public\\AppData\\Local',
  'Programs', 'DockerDesktop', 'resources', 'bin', 'docker.exe',
);
const DOCKER_BIN = process.platform === 'win32'
  ? (existsSync(WINDOWS_DOCKER_BIN) ? WINDOWS_DOCKER_BIN : 'docker.exe')
  : '/usr/bin/docker';
const RELATION = /^[A-Za-z_][A-Za-z0-9_$]*\.[A-Za-z_][A-Za-z0-9_$]*$/u;
const SHA256 = /^[0-9a-f]{64}$/iu;
const FINAL_STARTUP_LOG = /PostgreSQL init process complete|database system is ready to accept connections[\s\S]*database system is ready to accept connections/iu;
const sha256 = (content) => createHash('sha256').update(content).digest('hex');

function fail(message) {
  throw new Error(message);
}

function checkedFile(repoRoot, relativePath) {
  const errors = [];
  const resolved = resolveBackupFile(repoRoot, relativePath, errors);
  if (!resolved) fail(errors.join('\n'));
  return resolved;
}

function resolveOutput(repoRoot, relativePath) {
  if (typeof relativePath !== 'string' || path.isAbsolute(relativePath)) fail('Output must be a relative path under .backups/.');
  const approvedRoot = path.resolve(repoRoot, '.backups');
  const output = path.resolve(repoRoot, relativePath);
  const lexicalRelative = path.relative(approvedRoot, output);
  if (lexicalRelative.startsWith('..') || path.isAbsolute(lexicalRelative)) fail('Output must remain under .backups/.');
  const backupRoot = realpathSync(approvedRoot);
  mkdirSync(path.dirname(output), { recursive: true });
  const outputParent = realpathSync(path.dirname(output));
  const relative = path.relative(backupRoot, outputParent);
  if (relative.startsWith('..') || path.isAbsolute(relative)) fail('Output escapes .backups/ through traversal or a symlink.');
  return output;
}

function validatedManifest(manifest) {
  if (!SHA256.test(String(manifest.batchDigest ?? ''))) fail('Manifest batchDigest must be SHA-256.');
  if (!Array.isArray(manifest.affectedRelations) || manifest.affectedRelations.length === 0) fail('Manifest must list affectedRelations.');
  if (!Array.isArray(manifest.artifactPaths) || manifest.artifactPaths.length === 0) fail('Manifest must list artifactPaths.');
  const unsupportedKeys = Object.keys(manifest)
    .filter((key) => !['batchDigest', 'affectedRelations', 'artifactPaths'].includes(key));
  if (unsupportedKeys.length > 0) fail('Caller-provided restored snapshots or metadata are not accepted as restore evidence.');
  const affectedRelations = [...new Set(manifest.affectedRelations)]
    .sort((left, right) => left.localeCompare(right));
  if (affectedRelations.some((relation) => !RELATION.test(relation))) fail('Affected relations must be schema-qualified identifiers.');
  const artifactPaths = [...new Set(manifest.artifactPaths)];
  if (artifactPaths.some((artifactPath) => typeof artifactPath !== 'string' || path.extname(artifactPath).toLowerCase() !== '.sql')) {
    fail('Restore artifacts must be plain SQL files under .backups/.');
  }
  return { batchDigest: manifest.batchDigest, affectedRelations, artifactPaths };
}

function docker(args, options = {}) {
  const execution = spawnSync(DOCKER_BIN, args, {
    encoding: options.input ? undefined : 'utf8',
    input: options.input,
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  if (execution.error) throw execution.error;
  if (execution.status !== 0) {
    const output = Buffer.isBuffer(execution.stderr) ? execution.stderr.toString('utf8') : execution.stderr;
    fail(`Disposable restore command failed: ${String(output ?? '').trim() || args.join(' ')}`);
  }
  return Buffer.isBuffer(execution.stdout) ? execution.stdout.toString('utf8') : execution.stdout;
}

function sleep(delayMs) {
  const delay = new Int32Array(new SharedArrayBuffer(4));
  Atomics.wait(delay, 0, 0, delayMs);
}

export function waitForPostgres(containerName, {
  runCommand = spawnSync,
  sleepFn = sleep,
  dockerBin = DOCKER_BIN,
  maxAttempts = 120,
  retryDelayMs = 250,
} = {}) {
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const readiness = runCommand(dockerBin, ['exec', containerName, 'pg_isready', '-U', 'postgres', '-d', 'postgres'], {
      encoding: 'utf8',
      stdio: 'pipe',
    });
    const logs = runCommand(dockerBin, ['logs', containerName], {
      encoding: 'utf8',
      stdio: 'pipe',
    });
    const logText = `${logs?.stdout ?? ''}\n${logs?.stderr ?? ''}`;
    const finalStartup = FINAL_STARTUP_LOG.test(logText);
    if (readiness.status === 0 && finalStartup) return;
    sleepFn(retryDelayMs);
  }
  fail('Disposable Postgres did not become ready within 30 seconds.');
}

function quotedRelation(relation) {
  return relation.split('.').map((identifier) => `"${identifier.replaceAll('"', '""')}"`).join('.');
}

function restoredRowCount(containerName, relation, runDocker = docker) {
  const output = runDocker([
    'exec',
    containerName,
    'psql',
    '-U',
    'postgres',
    '-d',
    'postgres',
    '-X',
    '-qAt',
    '-v',
    'ON_ERROR_STOP=1',
    '-c',
    `SELECT count(*) FROM ${quotedRelation(relation)};`,
  ]);
  if (!/^\d+\s*$/u.test(output)) fail(`Could not read restored row count for ${relation}.`);
  return Number(output.trim());
}

export function restoreBackupArtifacts({ artifactFiles, affectedRelations, dependencies = {} }) {
  const runDocker = dependencies.docker ?? docker;
  const wait = dependencies.waitForPostgres ?? ((containerName) => waitForPostgres(containerName));
  const runId = randomUUID();
  const containerName = `wasla-restore-${runId}`;
  const password = randomBytes(24).toString('hex');
  let started = false;
  try {
    runDocker([
      'run', '--rm', '--detach', '--network', 'none', '--name', containerName,
      '--env', `POSTGRES_PASSWORD=${password}`,
      POSTGRES_IMAGE,
    ]);
    started = true;
    wait(containerName);
    for (const artifactFile of artifactFiles) {
      runDocker([
        'exec', '-i', containerName, 'psql', '-U', 'postgres', '-d', 'postgres',
        '-X', '-q', '-v', 'ON_ERROR_STOP=1',
      ], { input: artifactFile.content });
    }
    const restoredRelations = affectedRelations.map((relation) => ({
      relation,
      rowCount: restoredRowCount(containerName, relation, runDocker),
    }));
    return { runId, restoredRelations };
  } finally {
    if (started) runDocker(['rm', '-f', containerName]);
  }
}

function writeRunSecret(repoRoot, runId, secret) {
  const relativePath = restoreKeyPath(runId);
  const absolutePath = path.resolve(repoRoot, relativePath);
  mkdirSync(path.dirname(absolutePath), { recursive: true });
  writeFileSync(absolutePath, secret, { flag: 'wx', mode: 0o600 });
}

export function generateRestoreValidation({ repoRoot, manifest }) {
  const validated = validatedManifest(manifest);
  const artifactFiles = validated.artifactPaths.map((artifactPath) => ({
    path: artifactPath,
    content: readFileSync(checkedFile(repoRoot, artifactPath)),
  }));
  const restore = restoreBackupArtifacts({
    artifactFiles,
    affectedRelations: validated.affectedRelations,
  });
  const artifact = {
    schemaVersion: RESTORE_SCHEMA_VERSION,
    workflow: RESTORE_WORKFLOW,
    status: 'passed',
    runId: restore.runId,
    generatedAt: new Date().toISOString(),
    batchDigest: validated.batchDigest,
    affectedRelations: validated.affectedRelations,
    backupArtifacts: artifactFiles.map((artifactFile) => ({
      path: artifactFile.path,
      sha256: sha256(artifactFile.content),
    })),
    restoredRelations: restore.restoredRelations,
  };
  const secret = randomBytes(32);
  writeRunSecret(repoRoot, restore.runId, secret);
  return { ...artifact, signature: restoreArtifactSignature(artifact, secret) };
}

export function replayRestoreValidation({ repoRoot, restoreValidation }) {
  if (!restoreValidation || typeof restoreValidation.artifactPath !== 'string') {
    fail('Restore-validation replay requires an artifact path.');
  }
  const artifactContent = readFileSync(checkedFile(repoRoot, restoreValidation.artifactPath));
  if (sha256(artifactContent) !== restoreValidation.artifactSha256) {
    fail('Restore-validation artifact changed before independent replay.');
  }
  const artifact = JSON.parse(artifactContent.toString('utf8'));
  if (!Array.isArray(artifact.affectedRelations) || artifact.affectedRelations.length === 0
      || artifact.affectedRelations.some((relation) => !RELATION.test(relation))) {
    fail('Restore-validation replay found invalid affected relations.');
  }
  if (new Set(artifact.affectedRelations).size !== artifact.affectedRelations.length) {
    fail('Restore-validation replay requires unique affected relations.');
  }
  if (!Array.isArray(artifact.backupArtifacts) || artifact.backupArtifacts.length === 0) {
    fail('Restore-validation replay found no backup artifacts.');
  }
  if (!Array.isArray(artifact.restoredRelations)) {
    fail('Restore-validation replay found no restored relation results.');
  }
  const restoredRelationNames = artifact.restoredRelations.map((entry) => entry?.relation);
  if (artifact.restoredRelations.some((entry) => !entry || !RELATION.test(String(entry.relation ?? ''))
      || !Number.isInteger(entry.rowCount) || entry.rowCount < 0)
      || new Set(restoredRelationNames).size !== restoredRelationNames.length
      || JSON.stringify([...restoredRelationNames].sort((left, right) => left.localeCompare(right)))
        !== JSON.stringify([...artifact.affectedRelations].sort((left, right) => left.localeCompare(right)))) {
    fail('Restore-validation replay requires exact, unique restored relation results.');
  }
  const backupPaths = new Set();
  const artifactFiles = artifact.backupArtifacts.map((backupArtifact) => {
    if (!backupArtifact || typeof backupArtifact.path !== 'string'
        || path.extname(backupArtifact.path).toLowerCase() !== '.sql'
        || backupPaths.has(backupArtifact.path)
        || !SHA256.test(String(backupArtifact.sha256 ?? ''))) {
      fail('Restore-validation replay found invalid backup artifact metadata.');
    }
    backupPaths.add(backupArtifact.path);
    const content = readFileSync(checkedFile(repoRoot, backupArtifact.path));
    if (sha256(content) !== backupArtifact.sha256) {
      fail(`Backup artifact changed before independent replay: ${backupArtifact.path}`);
    }
    return { path: backupArtifact.path, content };
  });
  const replay = restoreBackupArtifacts({
    artifactFiles,
    affectedRelations: [...new Set(artifact.affectedRelations)].sort((left, right) => left.localeCompare(right)),
  });
  const expectedRows = new Map(artifact.restoredRelations.map((entry) => [entry.relation, entry.rowCount]));
  const errors = replay.restoredRelations.flatMap((entry) => {
    const expected = expectedRows.get(entry.relation);
    return expected === entry.rowCount
      ? []
      : [`Independent restore replay found restored row count ${entry.rowCount} for ${entry.relation}; evidence claimed ${String(expected)}.`];
  });
  return { ok: errors.length === 0, errors, restoredRelations: replay.restoredRelations };
}

function main() {
  const [manifestPath, outputPath] = process.argv.slice(2);
  if (!manifestPath || !outputPath) fail('Usage: node scripts/database/validate-backup-restore.mjs <.backups/manifest.json> <.backups/restore-validation.json>');
  const manifest = JSON.parse(readFileSync(checkedFile(REPO_ROOT, manifestPath), 'utf8'));
  const output = resolveOutput(REPO_ROOT, outputPath);
  if (existsSync(output)) fail(`Restore-validation output already exists: ${outputPath}`);
  const artifact = generateRestoreValidation({ repoRoot: REPO_ROOT, manifest });
  writeFileSync(output, `${JSON.stringify(artifact, null, 2)}\n`, { flag: 'wx' });
  process.stdout.write(`Restore-validation artifact written: ${path.relative(REPO_ROOT, output)}\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
