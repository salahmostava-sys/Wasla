#!/usr/bin/env node

import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import {
  deploymentMessage,
  runProductionDeployment,
} from './deploy-production.mjs';
import { runSecurityRemediationPrepushGate } from './security-remediation-prepush.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export async function runSecurityRemediationProductionDeployment({
  repoRoot = REPO_ROOT,
  env = process.env,
  deps = {},
} = {}) {
  return runProductionDeployment({
    repoRoot,
    env,
    deps: {
      ...deps,
      runPrepushGate: runSecurityRemediationPrepushGate,
    },
  });
}

function printResult(result) {
  process.stdout.write(`${JSON.stringify(result.report, null, 2)}\n`);
  process.stdout.write(`\n${deploymentMessage(result)}\n`);
  process.exitCode = result.exitCode;
}

async function main() {
  printResult(await runSecurityRemediationProductionDeployment());
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await main();
  } catch (error) {
    process.stderr.write(`${error.stack ?? error.message}\n`);
    process.exitCode = 1;
  }
}
