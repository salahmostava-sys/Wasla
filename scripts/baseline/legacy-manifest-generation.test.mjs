import test from 'node:test';
import assert from 'node:assert/strict';

import { resolveGeneratedAt } from './generate-legacy-manifest.mjs';

test('legacy manifest generation reuses its timestamp when metadata is unchanged', () => {
  const candidate = { generatedAt: '2026-09-01T12:00:00.000Z', migrations: ['same'] };
  const existing = { generatedAt: '2026-09-01T11:54:24.662Z', migrations: ['same'] };

  assert.equal(resolveGeneratedAt(candidate, existing), existing.generatedAt);
});

test('legacy manifest generation refreshes its timestamp when metadata changes', () => {
  const candidate = { generatedAt: '2026-09-01T12:00:00.000Z', migrations: ['new'] };
  const existing = { generatedAt: '2026-09-01T11:54:24.662Z', migrations: ['old'] };

  assert.equal(resolveGeneratedAt(candidate, existing), candidate.generatedAt);
});
