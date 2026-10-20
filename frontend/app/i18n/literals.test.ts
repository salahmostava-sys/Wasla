import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LITERAL_EN } from '@app/i18n/literalCatalog';
import { translateLiteral } from '@app/i18n/literals';

const FRONTEND_ROOT = join(__dirname, '..', '..');
const SEARCH_ROOTS = ['app', 'modules', 'shared', 'services'];
/** `tl('…')` / `tlKey('…')` with a literal first argument (always single-quoted). */
const TL_CALL = /\btl(?:Key)?\(\s*'((?:[^'\\]|\\.)*)'/g;
const PLACEHOLDER = /\{\{\w+\}\}/g;

function collectSourceFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry !== 'node_modules') collectSourceFiles(full, acc);
      continue;
    }
    if (!/\.(ts|tsx)$/.test(entry) || /\.(test|spec)\.tsx?$/.test(entry)) continue;
    acc.push(full);
  }
  return acc;
}

function unescape(literal: string): string {
  return literal.replace(/\\(.)/g, (_, ch: string) => ({ n: '\n', r: '\r', t: '\t' } as Record<string, string>)[ch] ?? ch);
}

function collectLiteralKeys(): { key: string; where: string }[] {
  const refs: { key: string; where: string }[] = [];
  for (const root of SEARCH_ROOTS) {
    for (const file of collectSourceFiles(join(FRONTEND_ROOT, root))) {
      const source = readFileSync(file, 'utf8');
      const where = relative(FRONTEND_ROOT, file).replaceAll('\\', '/');
      TL_CALL.lastIndex = 0;
      for (let m = TL_CALL.exec(source); m !== null; m = TL_CALL.exec(source)) {
        refs.push({ key: unescape(m[1]), where });
      }
    }
  }
  return refs;
}

const placeholders = (text: string) => [...text.matchAll(PLACEHOLDER)].map((m) => m[0]).sort();

describe('translateLiteral', () => {
  it('keeps the Arabic in Arabic and interpolates', () => {
    expect(translateLiteral('ar', 'تعديل {{name}}', { name: 'أحمد' })).toBe('تعديل أحمد');
  });

  it('uses the English catalog in English', () => {
    expect(translateLiteral('en', 'تعديل {{name}}', { name: 'Ahmed' })).toBe('Edit Ahmed');
    expect(translateLiteral('en-US', 'حفظ')).toBe('Save');
  });

  it('falls back to the Arabic text, never a key, when a string is not in the catalog', () => {
    expect(translateLiteral('en', 'نص غير موجود في الكتالوج')).toBe('نص غير موجود في الكتالوج');
  });

  it('renders a missing value as empty and leaves an unknown placeholder untouched', () => {
    expect(translateLiteral('en', 'تعديل {{name}}', { name: null })).toBe('Edit ');
    expect(translateLiteral('ar', 'تعديل {{name}}', {})).toBe('تعديل {{name}}');
  });
});

describe('literal catalog', () => {
  const refs = collectLiteralKeys();

  it('finds the inline Arabic copy routed through tl()', () => {
    expect(refs.length).toBeGreaterThan(1000);
  });

  it('has an English entry for every tl() string', () => {
    const missing = refs.filter(({ key }) => !Object.prototype.hasOwnProperty.call(LITERAL_EN, key));
    expect(missing).toEqual([]);
  });

  it('keeps the same placeholders on both sides', () => {
    const mismatched = Object.entries(LITERAL_EN)
      .filter(([ar, en]) => placeholders(ar).join() !== placeholders(en).join())
      .map(([ar]) => ar);
    expect(mismatched).toEqual([]);
  });

  it('has no English entry that is still Arabic', () => {
    // Allowed on purpose: the attendance import values a user must type in Arabic,
    // and the Arabic letters of a Saudi plate in the plate-number example.
    const intentionalArabic = /حاضر|غائب|إجازة براتب|إجازة مرضى|ا ب ج/g;
    const untranslated = Object.entries(LITERAL_EN)
      .filter(([, en]) => /[؀-ۿ]/.test(en.replace(intentionalArabic, '')))
      .map(([ar]) => ar);
    expect(untranslated).toEqual([]);
  });

  it('has no entries that nothing uses', () => {
    const used = new Set(refs.map(({ key }) => key));
    expect(Object.keys(LITERAL_EN).filter((key) => !used.has(key))).toEqual([]);
  });
});
