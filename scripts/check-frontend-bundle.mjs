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
  // Applies to every chunk except the ones named in `pinnedVendorChunks` below.
  // Raised from 250 KB → 270 KB after replacing SheetJS with ExcelJS for security.
  largestChunkGzipBytes: 270 * 1024,
  // Raised from 1500 KB → 1600 KB after extending react-hook-form + Zod validation
  // from a single form to five more across Employees, Salaries, Vehicles, and
  // Settings. Zod is now pulled into its own ~35 KB (raw) chunk instead of staying
  // confined to one lazy-loaded route; this is the direct, justified cost of closing
  // real validation gaps (unvalidated free-text fields, NaN-producing numeric
  // inputs) rather than incidental bloat.
  totalJavaScriptGzipBytes: 1600 * 1024,
};

/**
 * Third-party monoliths measured against their own ceiling rather than the
 * general largest-chunk rule.
 *
 * ExcelJS ships pre-bundled (exceljs.min.js) and cannot be code-split further;
 * jszip is already extracted into vendor-zip. Because it is also the largest
 * chunk in the build, the general rule had effectively become a pin on this one
 * dependency: at 265.0 KB against a 270 KB ceiling it had 5 KB of room, so a
 * routine ExcelJS patch release would fail the build. That reads as "a security
 * update broke the build", which is exactly the pressure that gets security
 * updates postponed.
 *
 * Giving it a named ceiling separates the two jobs. This one absorbs upstream
 * patch drift; `largestChunkGzipBytes` goes back to policing chunks we author,
 * where the current worst is the ~227 KB entry chunk.
 */
const pinnedVendorChunks = [
  { match: /^vendor-excel-/, label: 'vendor-excel (ExcelJS monolith)', gzipBytes: 285 * 1024 },
];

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
const pinnedFor = (name) => pinnedVendorChunks.find((chunk) => chunk.match.test(name));
const pinnedAssets = assets.filter((asset) => pinnedFor(asset.name));
const largestChunk = assets
  .filter((asset) => !pinnedFor(asset.name))
  .reduce(
    (largest, asset) => asset.gzipBytes > largest.gzipBytes ? asset : largest,
    { name: 'none', gzipBytes: 0 },
  );

console.log('Frontend bundle budget (gzip)');
console.log(`  Initial JavaScript: ${formatKilobytes(initialGzipBytes)} / ${formatKilobytes(budgets.initialGzipBytes)}`);
console.log(`  Largest chunk: ${largestChunk.name} at ${formatKilobytes(largestChunk.gzipBytes)} / ${formatKilobytes(budgets.largestChunkGzipBytes)}`);
console.log(`  Total JavaScript: ${formatKilobytes(totalJavaScriptGzipBytes)} / ${formatKilobytes(budgets.totalJavaScriptGzipBytes)}`);
for (const asset of pinnedAssets) {
  const pinned = pinnedFor(asset.name);
  console.log(`  ${pinned.label}: ${formatKilobytes(asset.gzipBytes)} / ${formatKilobytes(pinned.gzipBytes)}`);
}

const failures = [
  assertBudget('Initial JavaScript', initialGzipBytes, budgets.initialGzipBytes),
  assertBudget(`Largest chunk (${largestChunk.name})`, largestChunk.gzipBytes, budgets.largestChunkGzipBytes),
  assertBudget('Total JavaScript', totalJavaScriptGzipBytes, budgets.totalJavaScriptGzipBytes),
  ...pinnedAssets.map((asset) => {
    const pinned = pinnedFor(asset.name);
    return assertBudget(pinned.label, asset.gzipBytes, pinned.gzipBytes);
  }),
].filter(Boolean);

if (failures.length > 0) {
  console.error('\nBundle budget failed:');
  failures.forEach((failure) => console.error(`  - ${failure}`));
  process.exitCode = 1;
}
