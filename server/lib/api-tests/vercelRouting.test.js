import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const vercelConfig = JSON.parse(readFileSync(path.join(REPO_ROOT, 'vercel.json'), 'utf8'));

function matchesSource(source, pathname) {
  return new RegExp(`^${source}$`, 'u').test(pathname);
}

test('SPA fallback serves application routes without rewriting API or asset requests', () => {
  const spaFallback = vercelConfig.rewrites.find((rewrite) => rewrite.destination === '/index.html');
  assert.ok(spaFallback, 'expected an SPA rewrite to /index.html');

  assert.equal(matchesSource(spaFallback.source, '/attendance'), true);
  assert.equal(matchesSource(spaFallback.source, '/settings/users'), true);
  assert.equal(matchesSource(spaFallback.source, '/api/telegram-rider-alerts'), false);
  assert.equal(matchesSource(spaFallback.source, '/assets/vendor-sentry-old.js'), false);
});

test('/assets/* never rewrites to index.html', () => {
  const spaFallback = vercelConfig.rewrites.find((rewrite) => rewrite.destination === '/index.html');
  assert.ok(spaFallback, 'expected an SPA rewrite to /index.html');

  for (const assetPath of ['/assets/index-abc123.js', '/assets/vendor-pdf-old.js', '/assets/font.woff2']) {
    assert.equal(matchesSource(spaFallback.source, assetPath), false, assetPath);
  }
});

function cacheControlFor(pathname) {
  return vercelConfig.headers
    .filter((rule) => matchesSource(rule.source, pathname))
    .flatMap((rule) => rule.headers)
    .filter((header) => header.key.toLowerCase() === 'cache-control')
    .map((header) => header.value);
}

test('hashed assets are cached immutably for a year', () => {
  assert.deepEqual(cacheControlFor('/assets/vendor-pdf-abc123.js'), ['public, max-age=31536000, immutable']);
});

test('HTML entry points stay revalidated on every request', () => {
  for (const pathname of ['/', '/index.html', '/attendance']) {
    const values = cacheControlFor(pathname);
    assert.ok(values.length > 0, `expected a cache policy for ${pathname}`);
    assert.ok(values.every((value) => value.includes('no-cache') && !value.includes('immutable')), `${pathname}: ${values.join(', ')}`);
  }
});
