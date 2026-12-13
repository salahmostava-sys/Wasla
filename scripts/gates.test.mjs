/**
 * Meta-tests: verify that the quality GATES themselves work.
 *
 * Every other test in this repo checks the code. Nothing checked whether the
 * tools that check the code are wired up — and that gap shipped a crash to
 * production on 2026-07-25:
 *
 *   `npm run typecheck` ran `tsc --noEmit` against a solution-style
 *   tsconfig.json (`"files": []` + `references`), which type-checks ZERO files
 *   and always exits 0. Five lucide icons were used in
 *   OrdersSpreadsheetToolbar.tsx without being imported; tsc would have caught
 *   it but never ran, ESLint's `no-undef` is (correctly) off for TypeScript,
 *   no test covered the file, and esbuild does not type-check during build.
 *   Result: `ReferenceError: Download is not defined` in the browser.
 *
 * These tests fail if a gate stops gating. Run them in CI before anything else.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFileSync, rmSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const IS_WINDOWS = process.platform === 'win32';

/** Runs a command; returns { ok, output } instead of throwing. */
function run(command, args) {
  try {
    const stdout = execFileSync(command, args, {
      cwd: REPO_ROOT,
      stdio: 'pipe',
      encoding: 'utf8',
      shell: IS_WINDOWS, // npm is a .cmd shim on Windows
    });
    return { ok: true, output: stdout };
  } catch (error) {
    return { ok: false, output: `${error.stdout ?? ''}${error.stderr ?? ''}` };
  }
}

/** Writes a canary file, runs the gate, always cleans up. */
function withCanary(relativePath, contents, assertion) {
  const absolutePath = path.join(REPO_ROOT, relativePath);
  assert.equal(existsSync(absolutePath), false,
    `canary path ${relativePath} already exists — refusing to overwrite a real file`);
  writeFileSync(absolutePath, contents, 'utf8');
  try {
    assertion();
  } finally {
    rmSync(absolutePath, { force: true });
  }
}

// ─── typecheck ────────────────────────────────────────────────────────────────

test('typecheck gate rejects a plain type error', () => {
  withCanary(
    'frontend/modules/__gate_canary_type.ts',
    'export const notANumber: number = "definitely a string";\n',
    () => {
      const result = run('npm', ['run', 'typecheck', '-w', 'frontend']);
      assert.equal(result.ok, false,
        'npm run typecheck PASSED despite a deliberate type error.\n' +
        'The gate is not wired up. Check that the script runs `tsc -b` (build mode) — ' +
        '`tsc --noEmit` against a tsconfig with `"files": []` checks nothing.');
    },
  );
});

test('typecheck gate rejects an undefined identifier (the production-crash class)', () => {
  // This is the exact shape of the 2026-07-25 incident: a component references
  // an identifier that was never imported. It must not reach a build again.
  withCanary(
    'frontend/modules/__gate_canary_undef.tsx',
    'export const Canary = () => <div>{ThisWasNeverImported}</div>;\n',
    () => {
      const result = run('npm', ['run', 'typecheck', '-w', 'frontend']);
      assert.equal(result.ok, false,
        'npm run typecheck PASSED despite an undefined identifier.\n' +
        'This is the exact defect class that caused "ReferenceError: Download is not defined" ' +
        'in production. ESLint cannot cover it (no-undef is off for TS), so tsc must.');
    },
  );
});

// ─── lint ─────────────────────────────────────────────────────────────────────

test('lint gate rejects an unused variable', () => {
  withCanary(
    'frontend/modules/__gate_canary_lint.ts',
    'export const f = () => { const unusedOnPurpose = 1; return 2; };\n',
    () => {
      // lint:strict uses --max-warnings=0, so a warning must fail the run.
      const result = run('npm', ['run', 'lint:strict', '-w', 'frontend']);
      assert.equal(result.ok, false,
        'npm run lint:strict PASSED despite an unused variable — the lint gate is not strict.');
    },
  );
});

// ─── coverage scope ───────────────────────────────────────────────────────────

test('coverage measures the whole source tree, not only files an import chain reaches', () => {
  // With no coverage.include list, the v8 provider reports only files some test
  // imported — untested files leave the DENOMINATOR instead of counting as 0%.
  // That read 72% while the real figure was 25.7%, and let a 50% threshold pass
  // on a 36% subset. (Vitest 3 spelled this `all: true`; in Vitest 4 that option
  // is gone and `include` is the mechanism, so assert on `include`.)
  const config = readFileSync(path.join(REPO_ROOT, 'frontend/vitest.config.ts'), 'utf8');
  // Drop whole-line comments before asserting: the explanatory comments in that
  // file quote the very option names under test, so prose would register as
  // configuration. Done line-wise on purpose — a regex for /* */ cannot be used
  // here because glob patterns like 'app/**/*.{ts,tsx}' contain both /* and */
  // and a block-comment matcher swallows arbitrary spans of real config.
  const configOnly = config
    .split('\n')
    .filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line))
    .join('\n');
  const coverageIndex = configOnly.indexOf('coverage:');
  assert.notEqual(coverageIndex, -1, 'no coverage block found in vitest.config.ts');
  const coverageBlock = configOnly.slice(coverageIndex);

  assert.match(coverageBlock, /include:\s*\[/,
    'vitest coverage.include is not set. Coverage then reports only files a test happens ' +
    'to import, so the percentage and its threshold both measure a subset of the codebase.');

  for (const root of ['app/', 'modules/', 'shared/', 'services/']) {
    assert.ok(coverageBlock.includes(root),
      `coverage.include does not cover ${root} — that whole tree would be invisible to the metric`);
  }

  assert.doesNotMatch(coverageBlock, /\ball\s*:\s*true\b/,
    '`coverage.all` was removed in Vitest 4 and is rejected by typecheck; use `include`.');
});

// ─── permission-key enforcement ───────────────────────────────────────────────

test('every grantable permission key is enforced somewhere', () => {
  // Guards against the W-001 shape: a key is offered in the admin permission
  // matrix, an admin denies it, and the route ignores it because it guards on a
  // different key. Silent, and it misleads whoever set the permission.
  const keysFile = readFileSync(
    path.join(REPO_ROOT, 'frontend/shared/constants/permissionPages.ts'), 'utf8');
  const keys = [...keysFile.matchAll(/key:\s*'([a-z_0-9]+)'/g)].map((m) => m[1]);
  assert.ok(keys.length > 0, 'could not parse any permission keys — did permissionPages.ts move?');

  const appFile = readFileSync(path.join(REPO_ROOT, 'frontend/app/App.tsx'), 'utf8');

  // Keys enforced only on the server, with the enforcing location recorded so
  // this allowlist stays auditable rather than becoming a dumping ground.
  const SERVER_ENFORCED_ONLY = new Map([
    ['ai_analytics', 'server/lib/domains/ai.js:233 — RPC has_permission(ai_analytics, view)'],
    ['finance', 'RLS has_permission(financials, …) → finance on advances, advance_installments, '
      + 'external_deductions, pl_records, advance_import_batches; also locked_months and the '
      + 'advance-attachments bucket (migrations 20260813140000 and 20261027120000 for the alias policies, '
      + '20260813150000 and 20261004114426 for locked_months, 20260716000000 for the bucket)'],
  ]);

  // Scan in-process. An earlier version shelled out to ripgrep, which is not
  // installed here: the command failed, output came back empty, and the test
  // reported three genuinely-enforced keys as unenforced. No external tool.
  const componentKeys = new Set();
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) { walk(full); continue; }
      if (!/\.tsx?$/.test(entry.name) || /\.test\./.test(entry.name)) continue;
      for (const m of readFileSync(full, 'utf8')
        .matchAll(/usePermissions\(\s*['"]([a-z_0-9]+)['"]\s*\)/g)) {
        componentKeys.add(m[1]);
      }
    }
  };
  for (const root of ['frontend/modules', 'frontend/shared', 'frontend/app']) {
    walk(path.join(REPO_ROOT, root));
  }
  assert.ok(componentKeys.size > 0,
    'found zero usePermissions() call sites — the scan is broken, not the code');

  const unenforced = keys.filter((key) =>
    !SERVER_ENFORCED_ONLY.has(key) &&
    !appFile.includes(`pageKey="${key}"`) &&
    !componentKeys.has(key));

  assert.deepEqual(unenforced, [],
    'These permission keys can be granted or denied in the UI but are never read as a route ' +
    'guard or a component check, so setting them has no effect:\n  ' + unenforced.join('\n  ') +
    '\nEither enforce them, or add them to SERVER_ENFORCED_ONLY with the enforcing location.');
});

/**
 * `npm run ci:local` exists because GitHub Actions billing is suspended, so no
 * workflow runs at all. A local mirror is only worth having while it is a mirror:
 * the moment build.yml gains a gate that ci-local.mjs lacks, the command starts
 * reporting "All gates passed" for a tree CI would reject — worse than no mirror,
 * because it is trusted.
 *
 * So this compares the two lists directly. Conditional steps are excluded (CI runs
 * the Playwright ones only on pull requests, on `[e2e]`, or on manual dispatch), as
 * is the lcov path rewrite, which is plumbing for SonarCloud rather than a gate.
 */
test('ci:local runs exactly the gates build.yml runs', async () => {
  const workflow = readFileSync(path.join(REPO_ROOT, '.github/workflows/build.yml'), 'utf8');

  // Only the build-and-test job; the sonarcloud job below it does no gating.
  const buildJob = workflow.slice(
    workflow.indexOf('build-and-test:'),
    workflow.indexOf('  sonarcloud:'),
  );
  assert.ok(buildJob.length > 0, 'could not isolate the build-and-test job from build.yml');

  /** Every `run:` in that job, paired with whether its step carried an `if:`. */
  const steps = buildJob.split('\n      - name: ').slice(1).map((step) => ({
    conditional: step.includes('\n        if: '),
    command: /\n {8}run: (.+)/.exec(`\n${step}`)?.[1]?.trim() ?? '',
  })).filter((step) => step.command);

  assert.ok(steps.length >= 8, `expected to find the workflow's run steps, found ${steps.length}`);

  const PLUMBING = new Set([
    // Rewrites coverage paths for SonarCloud; produces no pass/fail signal.
    String.raw`sed -i 's/SF:/SF:frontend\//g' frontend/coverage/lcov.info`,
  ]);

  const workflowGates = steps
    .filter((step) => !step.conditional && !PLUMBING.has(step.command))
    .map((step) => step.command);

  const { GATES } = await import('./ci-local.mjs');
  // A gate may run a different command locally, but only by declaring which workflow
  // step it stands for — see `npm ci` vs `npm ci --dry-run` in ci-local.mjs.
  const localGates = GATES.map((gate) => gate.workflowCommand ?? gate.command);

  assert.deepEqual(localGates, workflowGates,
    'ci-local.mjs has drifted from .github/workflows/build.yml.\n' +
    `  workflow: ${JSON.stringify(workflowGates, null, 2)}\n` +
    `  ci:local: ${JSON.stringify(localGates, null, 2)}\n` +
    'Update scripts/ci-local.mjs so a local pass means the same thing as a CI pass.');
});

// ─── workflow path-gate safety ───────────────────────────────────────────────

test('workflow path gates do not skip relevant frontend, AI, or Supabase changes', () => {
  const buildWorkflow = readFileSync(
    path.join(REPO_ROOT, '.github/workflows/build.yml'), 'utf8',
  );
  const auditWorkflow = readFileSync(
    path.join(REPO_ROOT, '.github/workflows/system-audit.yml'), 'utf8',
  );

  // Shared cross-runtime code is imported by frontend/server/api and must trigger build gates.
  assert.match(buildWorkflow, /frontend\/\*\|server\/\*\|api\/\*\|shared\/\*/,
    'Build classification must cover shared/* changes alongside frontend, server, and api');

  // A broad frontend selector covers new source, test, and tool/config paths.
  assert.match(buildWorkflow, /case "\$file" in\r?\n\s+frontend\/\*\)/,
    'E2E classification must cover every frontend path, including e2e and config files');

  // AI handlers are deployed from all three application entrypoint trees.
  assert.match(auditWorkflow, /ai-backend\/\*\|server\/\*\|api\/\*/,
    'AI smoke classification must cover ai-backend, server, and api changes');

  // Database governance helpers may live below scripts/database or scripts/baseline.
  assert.match(auditWorkflow, /scripts\/database\/\*\|scripts\/baseline\/\*/,
    'Supabase classification must cover database and baseline tooling changes');
});
