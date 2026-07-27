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

const API_DIR = path.dirname(fileURLToPath(import.meta.url));

const shimFiles = readdirSync(API_DIR).filter(
  (file) => file.endsWith('.js') && !file.endsWith('.test.js') && !file.startsWith('_'),
);

test('api shims exist to be checked', () => {
  assert.ok(shimFiles.length > 0, 'expected at least one api function shim');
});

test('every api shim imports a handler path that exists on disk', async () => {
  const handlers = await import('../server/lib/handlers.js');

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
