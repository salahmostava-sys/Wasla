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

const SUPABASE_REF = 'plxpehtkabmfkdlgjyin';

function cspDirective(name) {
  const csp = vercelConfig.headers
    .filter((rule) => matchesSource(rule.source, '/'))
    .flatMap((rule) => rule.headers)
    .find((header) => header.key === 'Content-Security-Policy');
  assert.ok(csp, 'expected a Content-Security-Policy header on /');
  const directive = csp.value.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${name} `));
  assert.ok(directive, `expected a ${name} directive`);
  return directive.split(/\s+/).slice(1);
}

test('CSP allows only named script origins', () => {
  const scriptSrc = cspDirective('script-src');
  assert.ok(!scriptSrc.includes('https://*.vercel.app'), scriptSrc.join(' '));
  assert.ok(!scriptSrc.includes('https://*.supabase.co'), scriptSrc.join(' '));
  for (const origin of ["'self'", 'https://browser.sentry-cdn.com', 'https://www.googletagmanager.com']) {
    assert.ok(scriptSrc.includes(origin), `script-src is missing ${origin}`);
  }
  assert.ok(!scriptSrc.includes("'unsafe-eval'"));
});

test('CSP connect-src and img-src name the Supabase project, not a wildcard', () => {
  const connectSrc = cspDirective('connect-src');
  assert.ok(connectSrc.every((origin) => !origin.includes('supabase.co') || origin.includes(SUPABASE_REF)), connectSrc.join(' '));
  assert.ok(!connectSrc.includes('https://*.vercel.app'), connectSrc.join(' '));
  assert.ok(connectSrc.includes(`https://${SUPABASE_REF}.supabase.co`));
  assert.ok(connectSrc.includes(`wss://${SUPABASE_REF}.supabase.co`));
  assert.ok(connectSrc.includes("'self'"));
  const imgSrc = cspDirective('img-src');
  assert.ok(!imgSrc.includes('https://*.supabase.co'), imgSrc.join(' '));
  assert.ok(imgSrc.includes(`https://${SUPABASE_REF}.supabase.co`));
});
