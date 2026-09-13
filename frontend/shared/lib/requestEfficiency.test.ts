import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const FRONTEND_ROOT = path.resolve(process.cwd());
const SOURCE_DIRECTORIES = ['app', 'modules', 'services', 'shared'];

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
});
