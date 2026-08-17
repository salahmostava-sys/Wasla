import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import i18n from '@app/i18n';

/**
 * The companion to the "never resolves a key to itself" check in `index.test.ts`.
 *
 * That test walks the translation table, so it can only catch a key that is *defined*
 * but empty. It cannot see a key that a component asks for and the table never had —
 * and `t()` answers an unknown key with the key itself, so the screen renders
 * "rowsPerPage" as literal text. Two `aria-label`s were shipping exactly that.
 *
 * This test walks the source instead: every `t('someKey')` in the app must resolve.
 */

const FRONTEND_ROOT = join(__dirname, '..', '..');
const SEARCH_ROOTS = ['app', 'modules', 'shared'];

/** `t('key')` / `t("key")` — single-argument literal calls only. */
const SINGLE_ARG_CALL = /\bt\(\s*(['"])([A-Za-z0-9_]+)\1\s*\)/g;
/** `t('key', { … })` — interpolation options, still a lookup that must resolve. */
const OPTIONS_CALL = /\bt\(\s*(['"])([A-Za-z0-9_]+)\1\s*,\s*\{/g;

function collectSourceFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      collectSourceFiles(full, acc);
      continue;
    }
    if (!/\.(ts|tsx)$/.test(entry)) continue;
    if (/\.(test|spec)\.tsx?$/.test(entry)) continue;
    acc.push(full);
  }
  return acc;
}

interface Reference {
  key: string;
  where: string;
}

function collectReferences(): Reference[] {
  const refs: Reference[] = [];
  for (const root of SEARCH_ROOTS) {
    for (const file of collectSourceFiles(join(FRONTEND_ROOT, root))) {
      const source = readFileSync(file, 'utf8');
      const where = relative(FRONTEND_ROOT, file).replaceAll('\\', '/');
      for (const pattern of [SINGLE_ARG_CALL, OPTIONS_CALL]) {
        pattern.lastIndex = 0;
        let match = pattern.exec(source);
        while (match !== null) {
          refs.push({ key: match[2], where });
          match = pattern.exec(source);
        }
      }
    }
  }
  return refs;
}

describe('i18n — referenced keys', () => {
  it('defines every key the app asks for', () => {
    const table = i18n.getResourceBundle('ar', 'translation') as Record<string, string>;
    const missing = [
      ...new Set(
        collectReferences()
          .filter((ref) => !(ref.key in table))
          .map((ref) => `${ref.key} (${ref.where})`),
      ),
    ].sort();

    expect(missing).toEqual([]);
  });

  it('finds a meaningful number of references, so the scan cannot silently pass', () => {
    // Guards the regex itself: a broken pattern would match nothing and the check
    // above would pass vacuously.
    expect(collectReferences().length).toBeGreaterThan(500);
  });
});
