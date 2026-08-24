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

test('asset responses cannot be cached as immutable HTML after a deployment miss', () => {
  const assetPath = '/assets/vendor-pdf-old.js';
  const matchingCacheHeaders = vercelConfig.headers
    .filter((rule) => matchesSource(rule.source, assetPath))
    .flatMap((rule) => rule.headers)
    .filter((header) => header.key.toLowerCase() === 'cache-control')
    .map((header) => header.value.toLowerCase());

  assert.ok(matchingCacheHeaders.length > 0, 'expected an explicit cache policy for static assets');
  assert.ok(
    matchingCacheHeaders.every((value) => !value.includes('immutable') && value.includes('must-revalidate')),
    `asset cache policy must revalidate deployment misses: ${matchingCacheHeaders.join(', ')}`,
  );
});
