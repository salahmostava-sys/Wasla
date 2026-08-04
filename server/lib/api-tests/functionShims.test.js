/**
 * Every api/*.js function is a thin shim that dynamic-imports its real handler
 * from server/lib/handlers.js. A dynamic import is only resolved when the route is
 * actually hit, so a wrong relative path is invisible until production traffic
 * arrives — and for a cron endpoint that means the first scheduled run.
 *
 * This happened: the functions were moved from api/functions/ to api/ and the
 * ../../ -> ../ path fix missed rider-daily-cron.js, which would have thrown
 * MODULE_NOT_FOUND the first time the schedule fired.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const API_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../api');

const shimFiles = readdirSync(API_DIR).filter(
  (file) => file.endsWith('.js') && !file.endsWith('.test.js') && !file.startsWith('_'),
);

const REPO_ROOT = path.resolve(API_DIR, '..');
const readRepoFile = (relative) => readFileSync(path.join(REPO_ROOT, relative), 'utf8');

/** Function names as Vercel derives them: api/<name>.js is served at /api/<name>. */
const functionNames = shimFiles.map((file) => file.replace(/\.js$/u, '')).sort();

test('api shims exist to be checked', () => {
  assert.ok(shimFiles.length > 0, 'expected at least one api function shim');
});

/**
 * The browser, the Vercel routes and the local Express server each hold their own
 * copy of the API path, and nothing used to check they agreed.
 *
 * They diverged: the shims moved from api/functions/ to api/, so Vercel began
 * serving /api/<name> while the frontend kept POSTing /api/functions/<name>. Local
 * dev stayed green because Express and the Vite proxy also kept the old prefix, so
 * every server function 405'd in production only.
 */
test('the frontend calls the path Vercel actually serves', () => {
  const source = readRepoFile('frontend/services/serverFunction.ts');
  const match = /fetch\(\s*`([^`]+)`/u.exec(source);
  assert.ok(match, 'expected a fetch(`...`) call in serverFunction.ts');

  assert.equal(
    match[1],
    '/api/${functionName}',
    'serverFunction.ts must target /api/<name>, matching api/<name>.js on Vercel',
  );
});

test('the Vite dev proxy covers the path the frontend calls', () => {
  const source = readRepoFile('frontend/vite.config.ts');
  assert.match(
    source,
    /["']\/api["']\s*:\s*\{/u,
    'vite proxy must forward /api, otherwise local dev and production disagree',
  );
});

test('local Express serves exactly the same routes as the deployed shims', () => {
  const source = readRepoFile('server/index.js');
  const routed = [...source.matchAll(/app\.(?:post|get)\(\s*'\/api\/([^']+)'/gu)]
    .map((m) => m[1]);

  for (const name of functionNames) {
    assert.ok(
      routed.includes(name),
      `server/index.js has no route for /api/${name} — local dev would diverge from production`,
    );
  }
  for (const route of routed) {
    assert.ok(
      functionNames.includes(route),
      `server/index.js routes /api/${route}, but no api/${route}.js exists to serve it in production`,
    );
  }
});

test('every api shim imports a handler path that exists on disk', async () => {
  const handlers = await import('../handlers.js');

  for (const file of shimFiles) {
    const source = readFileSync(path.join(API_DIR, file), 'utf8');
    const match = /const\s*\{\s*(\w+)\s*\}\s*=\s*await import\(\s*'([^']+)'\s*\)/u.exec(source);
    assert.ok(match, `${file}: expected a "const { handler } = await import('...')" line`);

    const [, exportName, importPath] = match;
    const resolved = path.resolve(API_DIR, importPath);
    assert.ok(
      existsSync(resolved),
      `${file}: imports '${importPath}', which resolves to a missing file (${resolved})`,
    );
    assert.equal(
      typeof handlers[exportName],
      'function',
      `${file}: imports '${exportName}', which server/lib/handlers.js does not export`,
    );
  }
});

test('every api shim requires _lib from the same directory', () => {
  for (const file of shimFiles) {
    const source = readFileSync(path.join(API_DIR, file), 'utf8');
    const match = /require\(\s*'([^']*_lib)'\s*\)/u.exec(source);
    if (!match) continue; // the cron shim deliberately skips _lib (no CORS, GET allowed)
    const resolved = path.resolve(API_DIR, `${match[1]}.js`);
    assert.ok(existsSync(resolved), `${file}: requires '${match[1]}', which does not exist`);
  }
});
