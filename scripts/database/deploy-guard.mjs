#!/usr/bin/env node

import { createHash } from 'node:crypto';
import {
  existsSync,
  lstatSync,
  readFileSync,
  readdirSync,
  realpathSync,
} from 'node:fs';
import path from 'node:path';

import { splitSqlStatements } from '../check-migration-history.mjs';
import {
  RESTORE_SCHEMA_VERSION,
  RESTORE_WORKFLOW,
  restoreKeyPath,
  restoreSignatureMatches,
} from './restore-evidence.mjs';

export const BLOCKED_RAW_COMMANDS = ['db push', 'migration repair', 'db reset --linked'];

const BACKUP_ROOT = '.backups';
const JAVASCRIPT_EXTENSIONS = new Set(['.js', '.mjs', '.cjs', '.ts', '.tsx']);
const COMMAND_TEXT_EXTENSIONS = new Set(['.sh', '.bash', '.zsh', '.ps1', '.cmd', '.bat', '.yml', '.yaml']);
const SKIP_DIRS = new Set([
  'node_modules', 'dist', 'build', 'coverage', 'vendor', '.next', '.vercel',
  '.git', '.backups', '.tmp', '.temp', '.local', '.cache',
  '.agents', '.claude', '.design', 'artifacts', 'graphify-out', 'public',
]);
const SHA256 = /^[0-9a-f]{64}$/iu;
const IDENTIFIER_PART = '(?:"(?:[^"]|"")+"|[A-Za-z_][A-Za-z0-9_$]*)';
const IDENTIFIER = `${IDENTIFIER_PART}(?:\\s*\\.\\s*${IDENTIFIER_PART})?`;

export function assertProductionProjectRef({ linkedRef, expectedRef }) {
  const errors = [];
  if (!linkedRef) errors.push('No linked Supabase project ref found — refusing to deploy.');
  else if (linkedRef !== expectedRef) {
    errors.push(`Linked project ref "${linkedRef}" does not match the expected Production ref "${expectedRef}" — refusing to deploy.`);
  }
  return { ok: errors.length === 0, errors };
}

/** Replace comments and literal bodies with spaces while retaining executable SQL. */
export function maskSqlNonExecutableText(sql) {
  let output = '';
  let index = 0;
  let blockDepth = 0;
  let dollarTag = null;
  let state = 'code';

  while (index < sql.length) {
    const char = sql[index];
    const next = sql[index + 1];

    if (state === 'line-comment') {
      if (char === '\n') {
        state = 'code';
        output += '\n';
      } else output += ' ';
      index += 1;
      continue;
    }
    if (state === 'block-comment') {
      if (char === '/' && next === '*') {
        blockDepth += 1;
        output += '  ';
        index += 2;
      } else if (char === '*' && next === '/') {
        blockDepth -= 1;
        output += '  ';
        index += 2;
        if (blockDepth === 0) state = 'code';
      } else {
        output += char === '\n' ? '\n' : ' ';
        index += 1;
      }
      continue;
    }
    if (state === 'single-quote') {
      if (char === "'" && next === "'") {
        output += '  ';
        index += 2;
      } else if (char === "'") {
        output += ' ';
        index += 1;
        state = 'code';
      } else {
        output += char === '\n' ? '\n' : ' ';
        index += 1;
      }
      continue;
    }
    if (state === 'dollar-quote') {
      if (sql.startsWith(dollarTag, index)) {
        output += ' '.repeat(dollarTag.length);
        index += dollarTag.length;
        dollarTag = null;
        state = 'code';
      } else {
        output += char === '\n' ? '\n' : ' ';
        index += 1;
      }
      continue;
    }

    if (char === '-' && next === '-') {
      state = 'line-comment';
      output += '  ';
      index += 2;
    } else if (char === '/' && next === '*') {
      state = 'block-comment';
      blockDepth = 1;
      output += '  ';
      index += 2;
    } else if (char === "'") {
      state = 'single-quote';
      output += ' ';
      index += 1;
    } else if (char === '$') {
      const match = sql.slice(index).match(/^\$[A-Za-z_][A-Za-z0-9_]*\$|^\$\$/u);
      if (match) {
        dollarTag = match[0];
        state = 'dollar-quote';
        output += ' '.repeat(dollarTag.length);
        index += dollarTag.length;
      } else {
        output += char;
        index += 1;
      }
    } else {
      output += char;
      index += 1;
    }
  }
  return output;
}

function canonicalRelation(relationSource) {
  const parts = [...relationSource.matchAll(/"(?:[^"]|"")*"|[A-Za-z_][A-Za-z0-9_$]*/gu)]
    .map((match) => match[0].startsWith('"')
      ? match[0].slice(1, -1).replaceAll('""', '"')
      : match[0].toLowerCase());
  return (parts.length === 1 ? ['public', ...parts] : parts).join('.');
}

const MUTATION_RULES = [
  { pattern: new RegExp(`\\bDELETE\\s+FROM\\s+(?:ONLY\\s+)?(${IDENTIFIER})`, 'iu'), label: 'DELETE' },
  { pattern: new RegExp(`\\bTRUNCATE(?:\\s+TABLE)?\\s+(?:ONLY\\s+)?(${IDENTIFIER})`, 'iu'), label: 'TRUNCATE' },
  { pattern: new RegExp(`\\bDROP\\s+TABLE(?:\\s+IF\\s+EXISTS)?\\s+(${IDENTIFIER})`, 'iu'), label: 'DROP TABLE' },
  { pattern: new RegExp(`\\bALTER\\s+TABLE(?:\\s+IF\\s+EXISTS)?\\s+(?:ONLY\\s+)?(${IDENTIFIER})[\\s\\S]*?\\bDROP\\s+COLUMN\\b`, 'iu'), label: 'DROP COLUMN' },
  { pattern: new RegExp(`\\bALTER\\s+TABLE(?:\\s+IF\\s+EXISTS)?\\s+(?:ONLY\\s+)?(${IDENTIFIER})[\\s\\S]*?\\bALTER\\s+COLUMN\\b[\\s\\S]*?\\bTYPE\\b`, 'iu'), label: 'ALTER COLUMN TYPE' },
];

function sqlTokens(statement) {
  return [...statement.matchAll(/"(?:[^"]|"")*"|[A-Za-z_][A-Za-z0-9_$]*|[.]/gu)]
    .map((match) => match[0]);
}

function isSqlIdentifier(token) {
  return Boolean(token && (token.startsWith('"') || /^[A-Za-z_][A-Za-z0-9_$]*$/u.test(token)));
}

function updateFinding(statement) {
  const tokens = sqlTokens(statement);
  const updateIndex = tokens.findIndex((token) => token.toUpperCase() === 'UPDATE');
  if (updateIndex < 0) return null;
  let cursor = updateIndex + 1;
  if (tokens[cursor]?.toUpperCase() === 'ONLY') cursor += 1;
  if (!isSqlIdentifier(tokens[cursor])) return null;
  const relationTokens = [tokens[cursor]];
  cursor += 1;
  if (tokens[cursor] === '.' && isSqlIdentifier(tokens[cursor + 1])) {
    relationTokens.push('.', tokens[cursor + 1]);
    cursor += 2;
  }
  if (tokens[cursor]?.toUpperCase() === 'AS') cursor += 2;
  else if (tokens[cursor]?.toUpperCase() !== 'SET' && isSqlIdentifier(tokens[cursor])) cursor += 1;
  if (tokens[cursor]?.toUpperCase() !== 'SET') return null;
  return { label: 'UPDATE', relation: canonicalRelation(relationTokens.join('')), excerpt: statement.slice(0, 160) };
}

export function containsDataDestructiveOperations(sql) {
  const findings = [];
  const executableSql = maskSqlNonExecutableText(sql);
  for (const statement of splitSqlStatements(executableSql)) {
    const normalized = statement.replace(/\s+/gu, ' ').trim();
    if (!normalized) continue;
    const update = updateFinding(normalized);
    if (update) findings.push(update);
    for (const rule of MUTATION_RULES) {
      const match = normalized.match(rule.pattern);
      if (match) findings.push({ label: rule.label, relation: canonicalRelation(match[1]), excerpt: normalized.slice(0, 160) });
    }
  }
  const affectedRelations = [...new Set(findings.map((finding) => finding.relation))].sort();
  return { destructive: findings.length > 0, findings, affectedRelations };
}

export function scanPendingFilesForDataLoss(pendingFilePaths, { readFile = readFileSync } = {}) {
  const byFile = [];
  for (const filePath of pendingFilePaths) {
    const result = containsDataDestructiveOperations(readFile(filePath, 'utf8'));
    if (result.destructive) byFile.push({ file: filePath, findings: result.findings, affectedRelations: result.affectedRelations });
  }
  return byFile;
}

export function calculateMigrationBatch({ repoRoot, pendingFilePaths, readFile = readFileSync }) {
  const files = pendingFilePaths.map((filePath) => {
    const filename = path.basename(filePath);
    const version = filename.match(/^(\d{14})_/u)?.[1];
    if (!version) throw new Error(`Pending migration filename has no 14-digit version: ${filename}`);
    const contentDigest = createHash('sha256').update(readFile(filePath)).digest('hex');
    return { version, filename, path: path.relative(repoRoot, filePath).replaceAll('\\', '/'), contentDigest };
  }).sort((left, right) => left.version.localeCompare(right.version) || left.filename.localeCompare(right.filename));
  const digest = createHash('sha256')
    .update(files.map((file) => `${file.version}\0${file.path}\0${file.contentDigest}\n`).join(''))
    .digest('hex');
  return { versions: files.map((file) => file.version), digest, files };
}

export function buildDeploymentConfirmation({ projectRef, headSha, pendingVersions, batchDigest }) {
  return `DEPLOY ${projectRef} HEAD ${headSha} MIGRATIONS ${pendingVersions.join(',') || 'none'} BATCH ${batchDigest}`;
}

function sameStringSet(left, right) {
  return JSON.stringify([...new Set(left)].sort()) === JSON.stringify([...new Set(right)].sort());
}

export function resolveBackupFile(repoRoot, relativePath, errors) {
  if (typeof relativePath !== 'string' || relativePath.trim() === '' || path.isAbsolute(relativePath)) {
    errors.push(`Backup path must be a relative path under the approved backup root ${BACKUP_ROOT}/: ${String(relativePath)}`);
    return null;
  }
  const approvedRoot = path.resolve(repoRoot, BACKUP_ROOT);
  const candidate = path.resolve(repoRoot, relativePath);
  const lexicalRelative = path.relative(approvedRoot, candidate);
  if (lexicalRelative.startsWith('..') || path.isAbsolute(lexicalRelative)) {
    errors.push(`Backup path escapes the approved backup root ${BACKUP_ROOT}/: ${relativePath}`);
    return null;
  }
  if (!existsSync(candidate)) {
    errors.push(`Backup artifact does not exist: ${relativePath}`);
    return null;
  }
  if (!existsSync(approvedRoot)) {
    errors.push(`Approved backup root does not exist: ${BACKUP_ROOT}/`);
    return null;
  }
  const realRoot = realpathSync(approvedRoot);
  const realCandidate = realpathSync(candidate);
  const realRelative = path.relative(realRoot, realCandidate);
  if (realRelative.startsWith('..') || path.isAbsolute(realRelative)) {
    errors.push(`Backup artifact resolves through a symlink outside the approved backup root: ${relativePath}`);
    return null;
  }
  if (!lstatSync(realCandidate).isFile()) {
    errors.push(`Backup artifact is not a regular file: ${relativePath}`);
    return null;
  }
  return realCandidate;
}

export function loadBackupEvidence({ repoRoot, evidencePath }) {
  const errors = [];
  const realPath = resolveBackupFile(repoRoot, evidencePath, errors);
  if (!realPath) return { ok: false, errors, evidence: null };
  try {
    return { ok: true, errors: [], evidence: JSON.parse(readFileSync(realPath, 'utf8')) };
  } catch (error) {
    return { ok: false, errors: [`Backup evidence is not valid JSON: ${error.message}`], evidence: null };
  }
}

function verifyArtifact({ repoRoot, artifact, expectedRelations, errors }) {
  if (!artifact || typeof artifact !== 'object') {
    errors.push('Backup evidence contains an invalid artifact record.');
    return;
  }
  const realPath = resolveBackupFile(repoRoot, artifact.path, errors);
  if (!SHA256.test(String(artifact.sha256 ?? ''))) errors.push(`Backup artifact checksum is not SHA-256: ${artifact.path ?? '(missing path)'}`);
  if (realPath) {
    const actual = createHash('sha256').update(readFileSync(realPath)).digest('hex');
    if (actual !== artifact.sha256) errors.push(`Backup artifact checksum mismatch for ${artifact.path}: expected ${artifact.sha256}, got ${actual}`);
  }
  for (const relation of expectedRelations) {
    if (!Number.isInteger(artifact.rowCounts?.[relation]) || artifact.rowCounts[relation] < 0) {
      errors.push(`Backup artifact ${artifact.path ?? '(missing path)'} has no valid row count for affected relation ${relation}`);
    }
  }
}

function parsedRestoreArtifact(content, errors) {
  try {
    return JSON.parse(content.toString('utf8'));
  } catch (error) {
    errors.push(`Restore-validation artifact is not valid JSON: ${error.message}`);
    return null;
  }
}

function verifyRestoreSignature({ repoRoot, artifact, errors }) {
  let keyPath;
  try {
    keyPath = restoreKeyPath(artifact.runId);
  } catch (error) {
    errors.push(error.message);
    return;
  }
  const realKeyPath = resolveBackupFile(repoRoot, keyPath, errors);
  if (!realKeyPath) return;
  if (!restoreSignatureMatches(artifact, readFileSync(realKeyPath))) {
    errors.push('Restore-validation artifact signature is invalid.');
  }
}

function verifyRestoreBackupBindings({ artifact, evidence, errors }) {
  const restoredBackups = artifact.backupArtifacts ?? [];
  if (!sameStringSet(restoredBackups.map((backup) => backup.path), (evidence.artifacts ?? []).map((backup) => backup.path))) {
    errors.push('Restore-validation backup artifact set does not match backup evidence.');
  }
  for (const backup of evidence.artifacts ?? []) {
    const restored = restoredBackups.find((candidate) => candidate.path === backup.path);
    if (!restored || restored.sha256 !== backup.sha256) {
      errors.push(`Restore-validation artifact is not bound to backup artifact ${backup.path}.`);
    }
  }
}

function verifyRestoredRelations({ artifact, evidence, expectedRelations, errors }) {
  const restoredRelations = artifact.restoredRelations ?? [];
  if (!sameStringSet(restoredRelations.map((entry) => entry.relation), expectedRelations)) {
    errors.push('Restore-validation restored relation set does not match the deployment.');
  }
  for (const relation of expectedRelations) {
    const restored = restoredRelations.find((entry) => entry.relation === relation);
    if (!restored || !Number.isInteger(restored.rowCount) || restored.rowCount < 0) {
      errors.push(`Restore-validation artifact has no restored row count for ${relation}.`);
      continue;
    }
    if ((evidence.artifacts ?? []).some((backup) => backup.rowCounts?.[relation] !== restored.rowCount)) {
      errors.push(`Restore-validation row count does not match backup evidence for ${relation}.`);
    }
  }
}

function verifyRestoreArtifact({ repoRoot, restoreValidation, evidence, expectedRelations, errors }) {
  if (!restoreValidation || typeof restoreValidation.artifactPath !== 'string') {
    errors.push('Backup evidence must reference a repository restore-validation artifact; a caller-written pass boolean is not accepted.');
    return;
  }
  const realPath = resolveBackupFile(repoRoot, restoreValidation.artifactPath, errors);
  if (!SHA256.test(String(restoreValidation.artifactSha256 ?? '')) || !realPath) {
    errors.push('Restore-validation artifact checksum is missing or invalid.');
    return;
  }
  const content = readFileSync(realPath);
  const actual = createHash('sha256').update(content).digest('hex');
  if (actual !== restoreValidation.artifactSha256) {
    errors.push(`Restore-validation artifact checksum mismatch: expected ${restoreValidation.artifactSha256}, got ${actual}`);
    return;
  }
  const artifact = parsedRestoreArtifact(content, errors);
  if (!artifact) return;
  if (artifact.schemaVersion !== RESTORE_SCHEMA_VERSION || artifact.workflow !== RESTORE_WORKFLOW || artifact.status !== 'passed') {
    errors.push('Restore-validation artifact was not produced as a passing repository validation workflow result.');
  }
  if (Number.isNaN(Date.parse(artifact.generatedAt))) errors.push('Restore-validation artifact generatedAt is invalid.');
  verifyRestoreSignature({ repoRoot, artifact, errors });
  if (artifact.batchDigest !== evidence.batchDigest) errors.push('Restore-validation artifact batch digest does not match backup evidence.');
  if (!sameStringSet(artifact.affectedRelations ?? [], expectedRelations)) errors.push('Restore-validation artifact affected relations do not match the deployment.');
  verifyRestoreBackupBindings({ artifact, evidence, errors });
  verifyRestoredRelations({ artifact, evidence, expectedRelations, errors });
}

export function validateBackupEvidence({ evidence, repoRoot, expectedBatch, expectedRelations }) {
  const errors = [];
  if (!evidence || typeof evidence !== 'object') return { ok: false, errors: ['Backup evidence is missing or not a JSON object.'] };
  if (evidence.schemaVersion !== 1) errors.push('Backup evidence schemaVersion must be 1.');
  if (!sameStringSet(evidence.pendingMigrationVersions ?? [], expectedBatch.versions)) errors.push('Backup evidence pending migration versions do not match the current deployment batch.');
  if (evidence.batchDigest !== expectedBatch.digest) errors.push('Backup evidence batch digest does not match the current migration content digest.');
  if (!sameStringSet(evidence.affectedRelations ?? [], expectedRelations)) errors.push('Backup evidence affected relations do not match the destructive migration relations.');
  if (!Array.isArray(evidence.artifacts) || evidence.artifacts.length === 0) errors.push('Backup evidence must contain backup artifacts.');
  else for (const artifact of evidence.artifacts) verifyArtifact({ repoRoot, artifact, expectedRelations, errors });
  verifyRestoreArtifact({ repoRoot, restoreValidation: evidence.restoreValidation, evidence, expectedRelations, errors });
  const acknowledgement = evidence.humanAcknowledgement;
  if (!acknowledgement || typeof acknowledgement.by !== 'string' || !acknowledgement.by.trim() ||
      typeof acknowledgement.at !== 'string' || !acknowledgement.at.trim() ||
      typeof acknowledgement.statement !== 'string' || !acknowledgement.statement.trim()) {
    errors.push('Backup evidence must include explicit humanAcknowledgement.by, .at, and .statement.');
  }
  return { ok: errors.length === 0, errors };
}

export function checkImmutableCutoffFreshness({ policyImmutableThrough, remoteLatest }) {
  if (!remoteLatest) return { stale: false, reason: 'Remote latest unknown — cannot evaluate staleness.' };
  if (remoteLatest > policyImmutableThrough) {
    return { stale: true, reason: `POLICY UPDATE REQUIRED: Production latest migration ${remoteLatest} is newer than immutableThrough ${policyImmutableThrough}.` };
  }
  return { stale: false, reason: null };
}

function shouldScanExecutableFile(filePath, relativePath) {
  if (path.basename(filePath).toLowerCase() === 'package.json') return true;
  const extension = path.extname(filePath).toLowerCase();
  if (JAVASCRIPT_EXTENSIONS.has(extension) || COMMAND_TEXT_EXTENSIONS.has(extension)) return true;
  if (extension === '.sql' && relativePath.startsWith('supabase/oneoff/')) return true;
  if (extension === '' && (relativePath.startsWith('.husky/') || readFileSync(filePath, 'utf8').startsWith('#!'))) return true;
  return false;
}

function walkExecutableFiles(repoRoot, dir = repoRoot) {
  if (!existsSync(dir)) return [];
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const target = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walkExecutableFiles(repoRoot, target));
    else if (entry.isFile()) {
      const relative = path.relative(repoRoot, target).replaceAll('\\', '/');
      if (shouldScanExecutableFile(target, relative)) files.push(target);
    }
  }
  return files;
}

function normalizeShell(command) {
  return command.replace(/\\\r?\n/gu, ' ').replace(/`\r?\n/gu, ' ').replace(/\s+/gu, ' ').trim();
}

function findShellViolation(command) {
  const normalized = normalizeShell(command);
  const supabaseBinary = '(?:["\']?[^\\s;|&"\']*[/\\\\])?supabase(?:\\.(?:cmd|exe|ps1))?';
  const npxOption = '(?:--yes|-y|--package(?:=[^\\s]+|\\s+[^\\s]+))';
  const binary = `(?:${supabaseBinary}|npx(?:\\s+${npxOption})*\\s+${supabaseBinary})`;
  const patterns = [
    { blocked: 'db push', pattern: new RegExp(`${binary}\\s+db\\s+push\\b`, 'iu') },
    { blocked: 'migration repair', pattern: new RegExp(`${binary}\\s+migration\\s+repair\\b`, 'iu') },
    { blocked: 'db reset --linked', pattern: new RegExp(`${binary}\\s+db\\s+reset\\b[^;&|]*?--linked\\b`, 'iu') },
  ];
  return patterns.find((entry) => entry.pattern.test(normalized))?.blocked ?? null;
}

function tokenizeJavaScript(source) {
  const tokens = [];
  let index = 0;
  while (index < source.length) {
    const char = source[index];
    if (/\s/u.test(char)) { index += 1; continue; }
    if (char === '/' && source[index + 1] === '/') { index = source.indexOf('\n', index + 2); if (index < 0) break; continue; }
    if (char === '/' && source[index + 1] === '*') { const end = source.indexOf('*/', index + 2); index = end < 0 ? source.length : end + 2; continue; }
    if (char === "'" || char === '"' || char === '`') {
      const quote = char;
      let value = '';
      index += 1;
      while (index < source.length) {
        if (source[index] === '\\') { value += source[index + 1] ?? ''; index += 2; continue; }
        if (source[index] === quote) { index += 1; break; }
        value += source[index];
        index += 1;
      }
      tokens.push({ type: 'string', value });
      continue;
    }
    const identifier = source.slice(index).match(/^[A-Za-z_$][A-Za-z0-9_$]*/u);
    if (identifier) { tokens.push({ type: 'identifier', value: identifier[0] }); index += identifier[0].length; continue; }
    if ('()[],.'.includes(char)) tokens.push({ type: 'punctuation', value: char });
    index += 1;
  }
  return tokens;
}

function arrayStrings(tokens, start) {
  if (tokens[start]?.value !== '[') return [];
  const values = [];
  for (let index = start + 1; index < tokens.length && tokens[index].value !== ']'; index += 1) {
    if (tokens[index].type === 'string') values.push(tokens[index].value);
  }
  return values;
}

function npxSupabaseArgs(args) {
  let packageIsSupabase = false;
  let cursor = 0;
  while (cursor < args.length && args[cursor].startsWith('-')) {
    const option = args[cursor];
    if (option === '-c' || option === '--call') {
      return findShellViolation(args[cursor + 1] ?? '') ? ['db', 'push'] : [];
    }
    if (option === '-p' || option === '--package') {
      packageIsSupabase ||= args[cursor + 1] === 'supabase';
      cursor += 2;
      continue;
    }
    if (option.startsWith('--package=')) {
      packageIsSupabase ||= option.slice('--package='.length) === 'supabase';
    }
    cursor += 1;
  }
  if (args[cursor] === 'supabase') return args.slice(cursor + 1);
  return packageIsSupabase ? args.slice(cursor) : [];
}

function findJavaScriptViolations(source, { allowGovernedPush = false } = {}) {
  const tokens = tokenizeJavaScript(source);
  const violations = [];
  let governedPushCount = 0;
  for (let index = 0; index < tokens.length; index += 1) {
    const name = tokens[index].value;
    if (!['spawn', 'spawnSync', 'execFile', 'execFileSync', 'exec', 'execSync', 'runSupabase'].includes(name) || tokens[index + 1]?.value !== '(') continue;
    const first = tokens[index + 2];
    if (['exec', 'execSync'].includes(name) && first?.type === 'string') {
      const blocked = findShellViolation(first.value);
      if (blocked) violations.push(blocked);
      continue;
    }
    if (name === 'runSupabase') {
      const args = arrayStrings(tokens, index + 2);
      const governedCallSite = tokens[index - 1]?.value === '.' &&
        tokens[index - 2]?.value === 'runtime' && tokens[index - 3]?.value === 'push';
      const preciseGovernedPush = allowGovernedPush &&
        governedCallSite && governedPushCount === 0 &&
        args.length === 3 && args[0] === 'db' && args[1] === 'push' && args[2] === '--linked';
      if (preciseGovernedPush) governedPushCount += 1;
      if (args[0] === 'db' && args[1] === 'push' && !preciseGovernedPush) violations.push('db push');
      if (args[0] === 'migration' && args[1] === 'repair') violations.push('migration repair');
      continue;
    }
    if (first?.type !== 'string') continue;
    const args = arrayStrings(tokens, index + 4);
    const executable = path.basename(first.value).toLowerCase().replace(/\.(cmd|exe|ps1)$/u, '');
    const shellCommandViolation = findShellViolation(first.value);
    if (shellCommandViolation) {
      violations.push(shellCommandViolation);
      continue;
    }
    const effectiveArgs = executable === 'npx' ? npxSupabaseArgs(args) : args;
    if (executable !== 'supabase' && effectiveArgs.length === 0) continue;
    if (effectiveArgs[0] === 'db' && effectiveArgs[1] === 'push') violations.push('db push');
    if (effectiveArgs[0] === 'migration' && effectiveArgs[1] === 'repair') violations.push('migration repair');
    if (effectiveArgs[0] === 'db' && effectiveArgs[1] === 'reset' && effectiveArgs.includes('--linked')) violations.push('db reset --linked');
  }
  return [...new Set(violations)];
}

function executableFiles(repoRoot) {
  return walkExecutableFiles(repoRoot);
}

export function scanRepositoryForBlockedCommands(repoRoot) {
  const violations = [];
  for (const filePath of executableFiles(repoRoot)) {
    const relative = path.relative(repoRoot, filePath).replaceAll('\\', '/');
    const extension = path.extname(filePath).toLowerCase();
    const content = readFileSync(filePath, 'utf8');
    let blocked = [];
    if (path.basename(relative).toLowerCase() === 'package.json') {
      try {
        const scripts = JSON.parse(content).scripts ?? {};
        blocked = Object.values(scripts).map(findShellViolation).filter(Boolean);
      } catch (error) {
        violations.push({ file: relative, blocked: 'unparseable package.json', detail: error.message });
      }
    } else if (JAVASCRIPT_EXTENSIONS.has(extension)) {
      blocked = findJavaScriptViolations(content, { allowGovernedPush: relative === 'scripts/database/deploy-production.mjs' });
    } else {
      const found = findShellViolation(content);
      if (found) blocked = [found];
    }
    for (const command of blocked) violations.push({ file: relative, blocked: command });
  }
  return { ok: violations.length === 0, violations };
}
