import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import optimizeLocales from '@react-aria/optimize-locales-plugin';
import { visualizer } from "rollup-plugin-visualizer";
import { sentryVitePlugin } from "@sentry/vite-plugin";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isAnalyze = process.env.ANALYZE === 'true';
const isBundleAudit = process.env.BUNDLE_AUDIT === 'true';
const sentryRelease = process.env.SENTRY_RELEASE || process.env.VERCEL_GIT_COMMIT_SHA || process.env.GITHUB_SHA;

const salarySlipModules = [
  '/services/salarySlipTemplateService',
  '/modules/salaries/lib/buildBatchSlipHTML',
  '/modules/salaries/lib/generateSalarySlipBlob',
  '/modules/salaries/lib/salarySlipActions',
];

/**
 * jsPDF lazy-imports canvg only for `addSvgAsImage` (SVG → canvas), which Wasla
 * never calls: salary slips and letters render through `pdf.html()` and
 * html2canvas. Left alone, Rollup still emits canvg and its core-js polyfills as
 * a ~51 KB (gzip) on-demand chunk that counts against the total bundle budget.
 * The stub makes that dynamic import reject, so jsPDF reports "Could not load
 * canvg" if SVG-to-image is ever used.
 */
const CANVG_STUB_ID = '\0wasla-canvg-stub';
const stubUnusedCanvg: Plugin = {
  name: 'wasla-stub-unused-canvg',
  enforce: 'pre',
  resolveId: (source) => (source === 'canvg' ? CANVG_STUB_ID : null),
  load: (id) => (id === CANVG_STUB_ID
    ? 'throw new Error("canvg is not bundled: jsPDF addSvgAsImage is unsupported.");\nexport {};\n'
    : null),
};

const vendorChunkRules = [
  // Navigation progress and the preload helper share a small runtime chunk.
  { chunk: 'vendor-runtime', patterns: ['/node_modules/nprogress/'] },
  { chunk: 'vendor-styling', patterns: ['/tailwind-variants/', '/tailwind-merge/', '/clsx/'] },
  { chunk: 'vendor-monitoring', patterns: ['@sentry'] },
  { chunk: 'vendor-pdf-runtime', patterns: ['jspdf', 'html2canvas'] },
  { chunk: 'vendor-excel', patterns: ['exceljs'] },
  { chunk: 'vendor-zip', patterns: ['jszip'] },
  { chunk: 'vendor-icons', patterns: ['lucide-react'] },
  { chunk: 'vendor-supabase', patterns: ['@supabase'] },
  { chunk: 'vendor-query', patterns: ['@tanstack', 'react-query'] },
  { chunk: 'vendor-validation', patterns: ['/node_modules/zod/'] },
];

/**
 * Maps node_modules paths to explicit vendor chunk names.
 * Keep application-module exceptions ahead of dependency chunk rules.
 */
function resolveVendorChunk(id: string): string | undefined {
  // Vite's dynamic-import preloader is shared by every lazy route. If Rollup
  // leaves it in the PDF vendor chunk, the browser preloads jsPDF on every
  // initial visit just to access the helper. Keep the helper in a tiny runtime
  // chunk so PDF rendering remains on-demand.
  if (id.includes('vite/preload-helper')) return 'vendor-runtime';
  // Keep the salary-slip application modules (template service, HTML/PDF
  // builders) in their own chunk. Otherwise Rolldown folds this shared app code
  // into the jspdf `vendor-pdf-runtime` chunk, and any eager importer of the
  // template service (e.g. the shared employees chunk) then statically pulls the
  // entire jsPDF runtime into the initial modulepreload graph. Isolating it here
  // keeps jsPDF strictly on-demand without changing any behavior.
  const normalizedId = id.replaceAll('\\', '/');
  if (salarySlipModules.some((modulePath) => normalizedId.includes(modulePath))) {
    return 'salary-slip';
  }
  // Loaded on demand by the salary table's Excel export. Without an explicit chunk
  // the min-chunk-size merge folds it back into the salaries page chunk.
  if (normalizedId.includes('/modules/salaries/lib/salaryExcelExport')) return 'salary-excel-export';
  if (!id.includes('node_modules')) return undefined;
  return vendorChunkRules.find(({ patterns }) =>
    patterns.some((pattern) => normalizedId.includes(pattern)),
  )?.chunk;
}

export default defineConfig({
  server: {
    host: "0.0.0.0",
    port: 5000,
    allowedHosts: true,
    hmr: {
      overlay: false,
    },
    proxy: {
      // Must match how Vercel serves the shims: api/<name>.js -> /api/<name>.
      // Kept in sync with server/index.js by api/functionShims.test.js.
      "/api": {
        target: "http://localhost:3001",
        changeOrigin: true,
      },
    },
  },
  plugins: [
    stubUnusedCanvg,
    react(),
    // React Aria follows the app's Arabic/English language switcher.
    { ...optimizeLocales.rollup({ locales: ['ar', 'en'] }), enforce: 'pre' },
    ...(isAnalyze
      ? [
          visualizer({
            open: true,
            gzipSize: true,
            brotliSize: true,
            filename: 'dist/stats.html',
          }),
        ]
      : []),
    // Upload source maps to Sentry during production builds.
    // The audit keeps release/debug-ID instrumentation but never uploads maps.
    ...(process.env.SENTRY_AUTH_TOKEN || isBundleAudit
      ? [
          sentryVitePlugin({
            org: '6d5207f52c66',
            project: 'javascript-react',
            ...(isBundleAudit ? { authToken: '', telemetry: false } : {}),
            release: {
              inject: !sentryRelease,
              ...(sentryRelease ? { name: sentryRelease } : {}),
              ...(isBundleAudit ? { create: false } : {}),
            },
            bundleSizeOptimizations: { excludeDebugStatements: true },
          }),
        ]
      : []),
  ],
  resolve: {
    dedupe: [
      'react', 'react-dom',
      '@react-aria/focus', '@react-aria/interactions', '@react-aria/menu',
      '@react-stately/utils', '@react-stately/list',
    ],
    alias: {
      "@app": path.resolve(__dirname, "./app"),
      "@services": path.resolve(__dirname, "./services"),
      "@modules": path.resolve(__dirname, "./modules"),
      "@shared": path.resolve(__dirname, "./shared"),
      "@core": path.resolve(__dirname, "../shared"),
    },
  },
  // Set release once in Sentry.init rather than repeating it in every chunk.
  define: { 'import.meta.env.VITE_SENTRY_RELEASE': JSON.stringify(sentryRelease) ?? 'undefined' },
  build: {
    // Keep the instrumented Vercel build inside the existing bundle budget.
    minify: 'terser',
    terserOptions: { compress: { passes: 2 } },
    sourcemap: 'hidden', // Generates maps for Sentry upload without exposing sourceMappingURL in public bundles
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks: resolveVendorChunk,
        // Assign only matched modules; shared clients/utilities must not drag
        // salary/PDF chunks into the initial graph through hoisted dependencies.
        onlyExplicitManualChunks: true,
        // Merge tiny automatic chunks to reduce per-file Sentry/runtime overhead.
        // Explicit PDF/Excel chunks stay separate; Rollup preserves side effects.
        experimentalMinChunkSize: 30_000,
      },
    },
  },
});
