import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const FRONTEND_ROOT = path.resolve(process.cwd());
const SOURCE_DIRECTORIES = ['app', 'modules', 'services', 'shared'];
const MINIMUM_PAGE_CACHE_MS = 5 * 60_000;
const CACHE_POLICY_EXEMPTIONS = new Set(['shared/hooks/useSignedUrl.ts']);

function productionSources(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const absolutePath = path.join(directory, entry.name);
    if (entry.isDirectory()) return productionSources(absolutePath);
    if (!/\.(?:ts|tsx)$/u.test(entry.name) || /\.test\.(?:ts|tsx)$/u.test(entry.name)) return [];
    return [absolutePath];
  });
}

describe('frontend request efficiency policy', () => {
  it('does not issue scheduled polling requests from production pages or hooks', () => {
    const offenders = SOURCE_DIRECTORIES
      .flatMap((directory) => productionSources(path.join(FRONTEND_ROOT, directory)))
      .filter((file) => /refetchInterval\s*:|setInterval\s*\(/u.test(readFileSync(file, 'utf8')))
      .map((file) => path.relative(FRONTEND_ROOT, file).replaceAll('\\', '/'));

    expect(offenders).toEqual([]);
  });

  it('keeps page query results fresh long enough to avoid navigation refetch churn', () => {
    const offenders = SOURCE_DIRECTORIES
      .flatMap((directory) => productionSources(path.join(FRONTEND_ROOT, directory)))
      .flatMap((file) => {
        const relativePath = path.relative(FRONTEND_ROOT, file).replaceAll('\\', '/');
        if (CACHE_POLICY_EXEMPTIONS.has(relativePath)) return [];

        const source = readFileSync(file, 'utf8');
        const durations = [...source.matchAll(/staleTime\s*:\s*([\d_]+(?:\s*\*\s*[\d_]+)*)/gu)]
          .map((match) => match[1]
            .split('*')
            .map((part) => Number(part.trim().replaceAll('_', '')))
            .reduce((product, value) => product * value, 1));

        return durations.some((duration) => duration < MINIMUM_PAGE_CACHE_MS)
          ? [relativePath]
          : [];
      });

    expect(offenders).toEqual([]);
  });
});
