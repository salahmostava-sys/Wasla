/**
 * Keeps the Material Symbols subset honest.
 *
 * index.css requests the icon font with `icon_names=`, which serves ONLY the listed
 * glyphs — 5.3 KB instead of the full ~989 KB variable font. The cost of that win is
 * a second list to maintain: add an icon to a component, forget the URL, and the
 * glyph is simply absent from the font. The browser then falls back, and the fallback
 * for a ligature font is the ligature text itself, so the UI renders the literal word
 * `lock` where an icon belongs. That is exactly the bug this subset was introduced to
 * fix, and nothing else in the build would catch its return: the CSS is valid, the
 * class name is right, and the font loads successfully — just without that glyph.
 *
 * So this test compares the two lists directly, and also pins `display=block`, since
 * `swap` is what let the icon names leak on screen in the first place.
 *
 * Limitation worth knowing: a name that only exists at runtime (say, from an API
 * response) cannot be seen by a static scan. Every icon is currently a literal in the
 * source, and it should stay that way — see the `dynamic` note below.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Single-argument `fileURLToPath` — `new URL('./x', import.meta.url)` is rewritten by
// Vite's asset handling into a non-file URL and throws here.
const stylesDirectory = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(stylesDirectory, '..', '..');

const indexCss = readFileSync(path.join(stylesDirectory, 'index.css'), 'utf8');

/** The Material Symbols `@import`, isolated from the text-font one above it. */
const materialSymbolsImport = (() => {
  const match = /@import url\((['"])(?<url>[^'"]*Material\+Symbols[^'"]*)\1\)/.exec(indexCss);
  return match?.groups?.url ?? '';
})();

const requestedIcons = (() => {
  const list = /[?&]icon_names=([^&']+)/.exec(materialSymbolsImport)?.[1] ?? '';
  return list ? list.split(',') : [];
})();

/** Every source file that renders a Material Symbols ligature. */
const filesUsingMaterialSymbols = () => {
  const found: { file: string; source: string }[] = [];

  const walk = (directory: string) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const full = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== 'node_modules') walk(full);
        continue;
      }
      if (!/\.tsx?$/.test(entry.name) || entry.name.includes('.test.')) continue;
      const source = readFileSync(full, 'utf8');
      if (source.includes('material-symbols')) {
        found.push({ file: path.relative(frontendRoot, full), source });
      }
    }
  };

  for (const directory of ['app', 'modules', 'shared', 'services']) {
    walk(path.join(frontendRoot, directory));
  }

  return found;
};

const usedIcons = () => {
  const icons = new Map<string, string>(); // icon -> first file it appeared in

  for (const { file, source } of filesUsingMaterialSymbols()) {
    // A ligature written straight into the span: >lock</span>. `{f.icon}` is skipped
    // by the character class, and picked up by the second pattern instead.
    for (const match of source.matchAll(/material-symbols-outlined[^>]*>\s*([a-z_]+)\s*</g)) {
      if (!icons.has(match[1])) icons.set(match[1], file);
    }
    // Icon names held in a data array, e.g. `{ icon: 'local_shipping', … }`.
    for (const match of source.matchAll(/\bicon:\s*['"]([a-z_]+)['"]/g)) {
      if (!icons.has(match[1])) icons.set(match[1], file);
    }
  }

  return icons;
};

describe('Material Symbols subset', () => {
  it('requests a subset at all', () => {
    // If the `icon_names=` parameter is ever dropped, Google serves the whole
    // ~989 KB font again and every assertion below would pass vacuously.
    expect(materialSymbolsImport, 'Material Symbols @import not found in index.css').not.toBe('');
    expect(requestedIcons.length).toBeGreaterThan(0);
  });

  it('hides text while loading instead of leaking icon names', () => {
    // `display=swap` paints the ligature text as the fallback — the original bug.
    expect(materialSymbolsImport).toContain('display=block');
    expect(materialSymbolsImport).not.toContain('display=swap');
  });

  it('keeps the FILL axis, which LoginPage sets via fontVariationSettings', () => {
    expect(materialSymbolsImport).toContain('FILL');
  });

  it('finds the icons actually used in the source', () => {
    // Guards the scan itself: an empty result would make the comparison meaningless.
    expect(filesUsingMaterialSymbols().length).toBeGreaterThan(0);
    expect(usedIcons().size).toBeGreaterThan(0);
  });

  it('requests every icon the source renders', () => {
    const missing = [...usedIcons().entries()]
      .filter(([icon]) => !requestedIcons.includes(icon))
      .map(([icon, file]) => `${icon} (used in ${file})`);

    // Each of these would render as its own literal name on screen.
    expect(missing).toEqual([]);
  });

  it('requests nothing the source no longer uses', () => {
    const used = usedIcons();
    const unused = requestedIcons.filter((icon) => !used.has(icon));

    // Not cosmetic: every stale entry is dead weight in a font whose whole point is
    // being small, and a stale list is one nobody trusts.
    expect(unused).toEqual([]);
  });

  it('lists the icons alphabetically, so the URL stays reviewable', () => {
    expect(requestedIcons).toEqual([...requestedIcons].sort((a, b) => a.localeCompare(b)));
  });

  it('renders every icon name from a literal, so a static scan can see them all', () => {
    // The guard above can only compare what it can read. A name arriving from an API
    // or built by string concatenation would slip past it, so keep them literal.
    for (const { file, source } of filesUsingMaterialSymbols()) {
      const dynamic = [
        ...source.matchAll(/material-symbols-outlined[^>]*>\s*\{([^}]+)\}/g),
      ].map((match) => match[1].trim());

      // `{f.icon}` is allowed: it reads from a literal array in the same file, which
      // the `icon:` pattern above already collects. Anything else is not verifiable.
      const unverifiable = dynamic.filter((expression) => !/^[a-z]\w*\.icon$/i.test(expression));

      expect(unverifiable, `${file} builds an icon name the guard cannot verify`).toEqual([]);
    }
  });
});
