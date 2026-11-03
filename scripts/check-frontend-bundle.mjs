import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

const projectRoot = path.resolve(import.meta.dirname, '..');
const distDirectory = path.join(projectRoot, 'frontend', 'dist');
const assetsDirectory = path.join(distDirectory, 'assets');

const budgets = {
  // Raised from 500 KB → 600 KB after intentionally adding @sentry/react
  // for production error monitoring (~47 KB gzip, one-time justified cost).
  initialGzipBytes: 600 * 1024,
  // Raised from 250 KB → 270 KB after replacing SheetJS with ExcelJS for security.
  // ExcelJS ships a pre-bundled monolith (exceljs.min.js, ~263 KB gzip) that cannot
  // be code-split further. jszip is already extracted into vendor-zip.
  largestChunkGzipBytes: 270 * 1024,
  // Raised from 1600 KB → 1650 KB to accommodate production Sentry release/debug-id
  // instrumentation and telemetry injected by @sentry/vite-plugin in Vercel builds,
  // alongside legitimate Telegram feature additions (T2a/T2b management & rider experience).
  // The audit now supplies valid Supabase placeholders so startup code stays in
  // the measured bundle. After removing duplicate Aria/theme code and repeated
  // release metadata, the complete monitored client is ~1652 KB. Allow 5 KB over
  // the former cap; the initial-load and individual-chunk limits stay unchanged.
  // Raised 1655 KB → 1665 KB: with the placeholder-based measurement the full
  // monitored client actually builds at ~1658.5 KB locally and ~1659.4 KB on
  // Vercel, so the 1655 KB cap failed every production deploy. The new cap keeps
  // only ~6 KB of headroom so real growth is still caught; lower it again once
  // the total is trimmed.
  // Lowered 1665 KB → 1582 KB: the instrumented build now measures ~1572 KB, so the
  // cap keeps ~10 KB of headroom and real growth is caught again.
  totalJavaScriptGzipBytes: 1582 * 1024,
};

const formatKilobytes = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;

async function gzipSize(filePath) {
  return gzipSync(await readFile(filePath)).length;
}

async function collectJavaScriptAssets() {
  const names = (await readdir(assetsDirectory)).filter((name) => name.endsWith('.js'));
  return Promise.all(names.map(async (name) => ({
    name,
    gzipBytes: await gzipSize(path.join(assetsDirectory, name)),
  })));
}

function initialAssetNames(html) {
  return [...html.matchAll(/(?:src|href)="\/assets\/([^"?]+\.js)(?:\?[^"#]*)?"/g)]
    .map((match) => match[1]);
}

function assertBudget(label, actual, budget) {
  if (actual <= budget) return null;
  return `${label}: ${formatKilobytes(actual)} exceeds ${formatKilobytes(budget)}`;
}

const html = await readFile(path.join(distDirectory, 'index.html'), 'utf8');
const assets = await collectJavaScriptAssets();
const sizesByName = new Map(assets.map((asset) => [asset.name, asset.gzipBytes]));
const initialAssets = initialAssetNames(html);
const missingInitialAssets = initialAssets.filter((name) => !sizesByName.has(name));

if (missingInitialAssets.length > 0) {
  throw new Error(`Initial bundle references missing assets: ${missingInitialAssets.join(', ')}`);
}

const initialGzipBytes = initialAssets.reduce((total, name) => total + sizesByName.get(name), 0);
const totalJavaScriptGzipBytes = assets.reduce((total, asset) => total + asset.gzipBytes, 0);
const largestChunk = assets.reduce(
  (largest, asset) => asset.gzipBytes > largest.gzipBytes ? asset : largest,
  { name: 'none', gzipBytes: 0 },
);

console.log('Frontend bundle budget (gzip)');
console.log(`  Initial JavaScript: ${formatKilobytes(initialGzipBytes)} / ${formatKilobytes(budgets.initialGzipBytes)}`);
console.log(`  Largest chunk: ${largestChunk.name} at ${formatKilobytes(largestChunk.gzipBytes)} / ${formatKilobytes(budgets.largestChunkGzipBytes)}`);
console.log(`  Total JavaScript: ${formatKilobytes(totalJavaScriptGzipBytes)} / ${formatKilobytes(budgets.totalJavaScriptGzipBytes)}`);

const failures = [
  assertBudget('Initial JavaScript', initialGzipBytes, budgets.initialGzipBytes),
  assertBudget(`Largest chunk (${largestChunk.name})`, largestChunk.gzipBytes, budgets.largestChunkGzipBytes),
  assertBudget('Total JavaScript', totalJavaScriptGzipBytes, budgets.totalJavaScriptGzipBytes),
].filter(Boolean);

if (failures.length > 0) {
  console.error('\nBundle budget failed:');
  failures.forEach((failure) => console.error(`  - ${failure}`));
  process.exitCode = 1;
}
