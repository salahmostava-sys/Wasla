import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { visualizer } from "rollup-plugin-visualizer";
import { sentryVitePlugin } from "@sentry/vite-plugin";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isAnalyze = process.env.ANALYZE === 'true';
const isBundleAudit = process.env.BUNDLE_AUDIT === 'true';

/**
 * Maps node_modules paths to explicit vendor chunk names.
 * Extracted to keep cognitive complexity below the sonarjs/cognitive-complexity
 * limit of 15 (the inline version with all branches reached 17).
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
  if (
    normalizedId.includes('/services/salarySlipTemplateService')
    || normalizedId.includes('/modules/salaries/lib/buildBatchSlipHTML')
    || normalizedId.includes('/modules/salaries/lib/generateSalarySlipBlob')
    || normalizedId.includes('/modules/salaries/lib/salarySlipActions')
  ) {
    return 'salary-slip';
  }
  if (!id.includes('node_modules')) return undefined;
  // Navigation progress and the preload helper are both small, self-contained
  // runtime utilities. Sharing their existing chunk keeps per-chunk overhead low.
  if (normalizedId.includes('/node_modules/nprogress/')) return 'vendor-runtime';
  if (id.includes('@sentry')) return 'vendor-monitoring';
  if (id.includes('jspdf') || id.includes('html2canvas')) return 'vendor-pdf-runtime';
  if (id.includes('exceljs')) return 'vendor-excel';
  if (id.includes('jszip')) return 'vendor-zip';
  if (id.includes('lucide-react')) return 'vendor-icons';
  if (id.includes('@supabase')) return 'vendor-supabase';
  if (id.includes('@tanstack') || id.includes('react-query')) return 'vendor-query';
  return undefined;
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
    react(),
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
            release: { inject: true, ...(isBundleAudit ? { create: false } : {}) },
            bundleSizeOptimizations: { excludeDebugStatements: true },
          }),
        ]
      : []),
  ],
  resolve: {
    dedupe: ["react", "react-dom"],
    alias: {
      "@app": path.resolve(__dirname, "./app"),
      "@services": path.resolve(__dirname, "./services"),
      "@modules": path.resolve(__dirname, "./modules"),
      "@shared": path.resolve(__dirname, "./shared"),
      "@core": path.resolve(__dirname, "../shared"),
    },
  },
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
        experimentalMinChunkSize: 20_000,
      },
    },
  },
});
