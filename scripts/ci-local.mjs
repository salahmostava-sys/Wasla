/**
 * Runs the CI quality gates locally, in the same order CI runs them.
 *
 * سبب وجوده: فوترة GitHub Actions متوقفة، فلا يعمل أي workflow — ويوم
 * 2026-08-10 دخل `main` كودٌ يحمل خطأ `tsc` ثم صُحّح بـ commit تالٍ، أي بعد
 * الدفع لا قبله. هذا ما يمنعه CI عادةً. حتى تعود الفوترة، هذا الأمر هو البوابة
 * الوحيدة، ويبقى مفيداً بعدها لالتقاط العطل قبل الدفع بدل انتظار دورة كاملة.
 *
 * القائمة أدناه ليست وصفاً حراً لما يفعله CI — بل نسخة منه، و
 * `scripts/gates.test.mjs` يفشل إذا اختلفت عن `.github/workflows/build.yml`.
 * مرآة تنحرف بصمت أسوأ من غياب المرآة، لأنها تمنح ثقة زائفة.
 */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * The unconditional gates from the `build-and-test` job, in order.
 *
 * `command` is what runs here; `workflowCommand` is set only where the local form
 * deliberately differs from the workflow's, and the guard compares against that.
 * Every divergence must be spelled out — an undocumented one is exactly the drift
 * this whole arrangement exists to prevent.
 */
export const GATES = [
  {
    name: 'Lockfile is installable and in sync',
    // CI runs `npm ci` against an empty runner. Doing that here would delete the
    // developer's node_modules and reinstall from scratch, so the dry run stands in:
    // it performs the same resolution and fails on the same lockfile/package.json
    // mismatch, in about a second, without touching the tree.
    command: 'npm ci --ignore-scripts --dry-run',
    workflowCommand: 'npm ci --ignore-scripts',
  },
  { name: 'Verify quality gates are wired up', command: 'node --test scripts/gates.test.mjs scripts/npm-audit-retry.test.mjs scripts/publish-frontend.test.mjs' },
  { name: 'Dependency audit (production)', command: 'node scripts/npm-audit-retry.mjs' },
  { name: 'TypeScript check', command: 'npm run typecheck -w frontend' },
  { name: 'Lint (strict – zero warnings)', command: 'npm run lint:strict -w frontend' },
  { name: 'Tests', command: 'npm run test:coverage -w frontend' },
  { name: 'Server and API tests', command: 'npm run test:server' },
  { name: 'Database script tests', command: 'npm run test:db-scripts' },
  { name: 'UI audit tests', command: 'npm run test:ui-audit' },
  { name: 'Pre-push gate tests', command: 'npm run test:prepush-gate' },
  { name: 'Deploy guard tests', command: 'npm run test:deploy-guard' },
  { name: 'Production deploy script tests', command: 'npm run test:deploy-production' },
  { name: 'Drift baseline tests', command: 'npm run test:drift-baseline' },
  // Includes production monitoring instrumentation without credentials or uploads.
  { name: 'Build', command: 'npm run build:instrumented -w frontend' },
  { name: 'Check frontend bundle budget', command: 'npm run audit:bundle' },
];

const GREEN = '\u001b[32m';
const RED = '\u001b[31m';
const DIM = '\u001b[2m';
const RESET = '\u001b[0m';

function runGate(gate) {
  const started = Date.now();
  const [file, ...args] = gate.command.split(' ');
  const result = spawnSync(file, args, {
    cwd: REPO_ROOT,
    stdio: 'inherit',
    // npm is a .cmd shim on Windows and is not directly executable.
    shell: process.platform === 'win32',
    env: { ...process.env, ...(gate.env ?? {}) },
  });
  return { ok: result.status === 0, seconds: ((Date.now() - started) / 1000).toFixed(1) };
}

function main() {
  // Default mirrors CI, which stops at the first failing step. `--all` keeps going
  // so one local run can surface everything that needs fixing.
  const continueOnFailure = process.argv.includes('--all');
  const results = [];

  for (const gate of GATES) {
    console.log(`\n${DIM}───── ${gate.command}${RESET}`);
    const { ok, seconds } = runGate(gate);
    results.push({ ...gate, ok, seconds });
    console.log(ok ? `${GREEN}✔ ${gate.name} (${seconds}s)${RESET}` : `${RED}✘ ${gate.name} (${seconds}s)${RESET}`);
    if (!ok && !continueOnFailure) {
      console.log(`\n${RED}Stopped at the first failure, as CI does. Re-run with --all to see every gate.${RESET}`);
      break;
    }
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${DIM}${'─'.repeat(52)}${RESET}`);
  for (const r of results) {
    console.log(`  ${r.ok ? `${GREEN}✔${RESET}` : `${RED}✘${RESET}`}  ${r.name} ${DIM}(${r.seconds}s)${RESET}`);
  }
  const skipped = GATES.length - results.length;
  if (skipped > 0) console.log(`  ${DIM}· ${skipped} gate(s) not reached${RESET}`);

  // The conditional Playwright steps are deliberately absent: CI runs them only on
  // pull requests, on `[e2e]` in the commit message, or on manual dispatch.
  console.log(`\n${DIM}E2E is not part of this run — CI gates it separately. Use: npx playwright test --project=public${RESET}`);

  if (failed.length > 0) {
    console.log(`${RED}${failed.length} gate(s) failed.${RESET}`);
    process.exit(1);
  }
  console.log(`${GREEN}All ${results.length} gates passed.${RESET}`);
}

// Importable by the guard test without executing the run.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
