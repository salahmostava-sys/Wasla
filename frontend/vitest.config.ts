import { defineConfig, mergeConfig, type ViteUserConfig } from 'vitest/config';
import viteConfig from './vite.config.ts';

// vite's defineConfig returns a union that also admits the callback and promise
// forms of a config export. vite.config.ts passes a plain object literal, so the
// value is a plain config; mergeConfig only accepts that narrower form.
// (Vitest 4 re-exports vite's UserConfig under the name ViteUserConfig.)
const baseConfig = viteConfig as ViteUserConfig;

export default mergeConfig(
  baseConfig,
  defineConfig({
    test: {
      globals: true,
      environment: 'jsdom',
      setupFiles: ['./vitest.setup.ts'],
      // Unbounded workers starved this machine: 14 forks failed to start and two
      // tests blew a 10s budget after running for 707s. Capping workers made the
      // same suite pass in 125s. Keep it capped so `test:coverage` is runnable.
      maxWorkers: '50%',
      // v8 coverage instrumentation slows every test down; a 5s default makes
      // component tests that pass without coverage time out with it.
      testTimeout: 20_000,
      // Exclude Playwright E2E specs — they must run via `playwright test`, not vitest
      exclude: [
        '**/node_modules/**',
        '**/dist/**',
        'e2e/**',
      ],
      env: {
        // Dummy Supabase credentials so client.ts doesn't throw during module init in tests.
        // Real network calls are always blocked by vi.mock('@services/supabase/client').
        VITE_SUPABASE_URL: 'https://test.supabase.co',
        VITE_SUPABASE_PUBLISHABLE_KEY: 'test-anon-key',
      },
      coverage: {
        provider: 'v8',
        reporter: ['text', 'json', 'json-summary', 'html', 'lcov'],
        // `include` is what makes coverage honest. With no include list the v8
        // provider reports only files some test imported — untested files vanish
        // from the DENOMINATOR rather than counting as 0%. That read 72% while
        // the real figure over the whole tree was 25.7%, and let a 50% threshold
        // pass on a 36% subset. It also hid that 32 files in modules/salaries
        // (salary persistence, approval, the WPS bank export) have no tests.
        // (Vitest 3 spelled this `all: true`; that option no longer exists in
        // Vitest 4 — `include` supersedes it. Do not re-add it.)
        include: [
          'app/**/*.{ts,tsx}',
          'modules/**/*.{ts,tsx}',
          'shared/**/*.{ts,tsx}',
          'services/**/*.ts',
        ],
        exclude: [
          'node_modules/',
          'vitest.setup.ts',
          '**/*.d.ts',
          '**/*.config.*',
          '**/mockData',
          '**/__mocks__',
          '**/__tests__',
          '**/*.test.{ts,tsx}',
          '**/types.ts',
          'services/supabase/types.ts', // generated from the DB schema
          'e2e/**',
        ],
        // Set just under the real measured figures (25.70 / 20.81 / 21.90 / 26.77
        // as of 2026-07-25) so the gate is honest instead of decorative. The old
        // 50% threshold passed only because `all: false` measured a 36% subset.
        // Raise these deliberately as coverage improves — never by narrowing
        // `include`, which would make the number climb while cover shrinks.
        thresholds: {
          statements: 25,
          branches: 20,
          functions: 21,
          lines: 26,
        },
      },
    },
  })
);
