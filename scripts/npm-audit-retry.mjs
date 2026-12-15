#!/usr/bin/env node

import { spawnSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const AUDIT_ARGS = ['audit', '--omit=dev', '--audit-level=high'];

const TRANSIENT_PATTERNS = [
  /npm\s+(?:warn|error)\s+audit\s+(?:429|500|502|503|504)\b/iu,
  /\b(?:429|500|502|503|504)\s+(?:Service Unavailable|Bad Gateway|Gateway Timeout|Too Many Requests|Internal Server Error)\b/iu,
  /\b(?:ECONNRESET|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|ECONNREFUSED)\b/iu,
  /socket hang up/iu,
];

export function isTransientAuditFailure(output) {
  const text = String(output ?? '');
  return TRANSIENT_PATTERNS.some((pattern) => pattern.test(text));
}

function runAuditCommand() {
  const bin = path.dirname(process.execPath);
  const npmCli = process.platform === 'win32'
    ? path.join(bin, 'node_modules/npm/bin/npm-cli.js')
    : path.resolve(bin, '../lib/node_modules/npm/bin/npm-cli.js');
  const result = spawnSync(process.execPath, [npmCli, ...AUDIT_ARGS], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    stdio: 'pipe',
  });

  const output = [result.stdout, result.stderr, result.error?.message]
    .filter(Boolean)
    .join('\n')
    .trimEnd();

  return {
    status: result.status ?? 1,
    output,
  };
}

export async function runAuditWithRetry({
  runAudit = runAuditCommand,
  wait = sleep,
  write = (message) => process.stdout.write(message),
  maxAttempts = 3,
  baseDelayMs = 15_000,
} = {}) {
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    write(`npm audit attempt ${attempt}/${maxAttempts}\n`);

    const result = runAudit();
    const status = Number.isInteger(result?.status) ? result.status : 1;
    const output = String(result?.output ?? '');

    if (output) write(`${output}\n`);
    if (status === 0) return 0;

    if (!isTransientAuditFailure(output)) {
      write('npm audit failed for a non-transient reason; not retrying.\n');
      return status || 1;
    }

    if (attempt === maxAttempts) {
      write('npm audit still has a transient registry/network failure after all retry attempts.\n');
      return status || 1;
    }

    const delayMs = baseDelayMs * attempt;
    write(`Temporary npm registry/network failure detected. Retrying in ${Math.round(delayMs / 1000)}s...\n`);
    await wait(delayMs);
  }

  return 1;
}

async function main() {
  process.exitCode = await runAuditWithRetry();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    process.stderr.write(`${error.stack ?? error.message}\n`);
    process.exitCode = 1;
  });
}
