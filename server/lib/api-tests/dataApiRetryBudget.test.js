import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { QueryClient } from '@tanstack/query-core';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

// These standalone modules have no runtime imports. Transpile their actual source
// so the integration test does not depend on native TypeScript import support.
async function importFrontendModule(relativePath) {
  const source = await readFile(new URL(relativePath, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}
const { createDataGatewayFetch } = await importFrontendModule('../../../frontend/services/supabase/dataGatewayFetch.ts');
const { safeRetry } = await importFrontendModule('../../../frontend/shared/lib/reactQuerySafety.ts');

for (const [status, budget] of [[503, 4], [520, 4], [403, 1], [500, 2]]) {
  test(`real SDK plus query layer: HTTP ${status} stays within ${budget} requests`, { timeout: 25000 }, async () => {
    const original = globalThis.fetch;
    let count = 0;
    const started = performance.now();
    globalThis.fetch = async () => {
      count++;
      return new Response(JSON.stringify({ message: 'Fixture failure', code: 'FIXTURE', details: '', hint: '' }), {
        status, headers: { 'Content-Type': 'application/json' },
      });
    };
    const client = createClient('https://fixture.invalid', 'fixture-public-key', {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: createDataGatewayFetch('https://fixture.invalid') },
    });
    const queries = new QueryClient({ defaultOptions: { queries: { retry: safeRetry, retryDelay: 0 } } });
    try {
      await assert.rejects(queries.fetchQuery({ queryKey: ['fixture', status], queryFn: async () => {
        const result = await client.from('employees').select('id');
        if (result.error) throw new Error('Service failure', { cause: result.error });
        return result.data;
      } }));
      assert.equal(count, budget);
      console.log(JSON.stringify({ status, requests: count, budget, elapsedMs: Math.round(performance.now() - started) }));
    } finally {
      queries.clear();
      globalThis.fetch = original;
    }
  });
}
