import { format } from 'node:util';
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, sep, extname } from 'node:path';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { chromium } from '@playwright/test';

const label = process.argv[2] ?? 'after';
const dist = resolve(process.argv[3] ?? 'frontend/dist');
await mkdir('.tmp/performance-speed', { recursive: true });
const config = JSON.parse(await readFile('vercel.json', 'utf8'));
const cache = config.headers.find(rule => rule.source === '/assets/(.*)').headers.find(header => header.key === 'Cache-Control').value;
const mime = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const server = createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  if (pathname.startsWith('/api/')) { res.setHeader('Content-Type', 'application/json'); res.end('[]'); return; }
  const file = resolve(dist, `.${pathname === '/login' || pathname === '/' ? '/index.html' : pathname}`);
  if (!file.startsWith(dist + sep)) { res.writeHead(403).end(); return; }
  try {
    const body = await readFile(file);
    const etag = `"${createHash('sha256').update(body).digest('hex')}"`;
    res.setHeader('ETag', etag);
    res.setHeader('Content-Type', mime[extname(file)] ?? 'application/octet-stream');
    res.setHeader('Cache-Control', pathname.startsWith('/assets/') ? cache : 'no-store');
    if (req.headers['if-none-match'] === etag) { res.writeHead(304).end(); return; }
    if (req.headers['accept-encoding']?.includes('gzip')) {
      res.setHeader('Content-Encoding', 'gzip');
      res.end(gzipSync(body));
    } else res.end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise(resolveListen => server.listen(0, '127.0.0.1', resolveListen));
const url = `http://127.0.0.1:${server.address().port}/login`;
const browser = await chromium.launch({ headless: true });
const samples = [];
try {
  for (let sample = 0; sample < 5; sample++) {
    const context = await browser.newContext();
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    // No production data/session is accessed; fonts and telemetry are excluded
    // identically in both measurements. Routing is avoided to preserve caching.
    await cdp.send('Network.setBlockedURLs', { urls: ['https://*'] });
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 80, downloadThroughput: 250000, uploadThroughput: 125000 });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    for (const state of ['cold', 'warm']) {
      await page.goto(url, { waitUntil: 'networkidle' });
      await page.locator('input[type="email"]').waitFor({ state: 'visible' });
      const metrics = await page.evaluate(() => {
        const assets = performance.getEntriesByType('resource').filter(entry => new URL(entry.name).pathname.startsWith('/assets/'));
        const navigation = performance.getEntriesByType('navigation')[0];
        return {
          readyMs: performance.now(), loadMs: navigation.loadEventEnd,
          fcpMs: performance.getEntriesByName('first-contentful-paint')[0]?.startTime,
          transferredBytes: assets.reduce((sum, entry) => sum + entry.transferSize, 0),
          assetCount: assets.length,
          javascriptBytes: assets.filter(entry => entry.name.endsWith('.js')).reduce((sum, entry) => sum + entry.encodedBodySize, 0),
          scripts: assets.filter(entry => entry.name.endsWith('.js')).map(entry => new URL(entry.name).pathname),
        };
      });
      samples.push({ sample, state, ...metrics, errors: [...errors] });
      if (sample === 0 && state === 'cold') await page.screenshot({ path: `.tmp/performance-speed/${label}.png`, fullPage: true });
    }
    await context.close();
  }
} finally {
  await browser.close();
  await new Promise(resolveClose => server.close(resolveClose));
}
const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const summary = Object.fromEntries(['cold', 'warm'].map(state => {
  const selected = samples.filter(sample => sample.state === state);
  return [state, Object.fromEntries(['readyMs', 'loadMs', 'fcpMs', 'transferredBytes', 'assetCount', 'javascriptBytes'].map(metric => [metric, median(selected.map(sample => sample[metric]))]))];
}));
await writeFile(`.tmp/performance-speed/${label}.json`, JSON.stringify({ label, cache, summary, samples }, null, 2));
process.stdout.write(format(JSON.stringify({ label, cache, summary, errors: samples.flatMap(sample => sample.errors) }, null, 2)) + '\n');
