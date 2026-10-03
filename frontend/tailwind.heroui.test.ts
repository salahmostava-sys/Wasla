/**
 * Guards the contract that makes HeroUI safe to have in this app:
 *
 *  1. Adding the HeroUI plugin must not change what ANY class the app already
 *     ships resolves to. Both systems declare `primary`, `secondary`,
 *     `background`, `foreground`, `success` and `warning`; the app's own
 *     `theme.extend` has to keep winning, or ~1,600 existing utilities silently
 *     repaint themselves in HeroUI's palette.
 *  2. The tokens HeroUI *does* own must carry Wasla's colours, not HeroUI's
 *     stock 212° blue / 339° magenta / 270° purple.
 *
 * Both are cheap to assert and impossible to eyeball, which is exactly why they
 * live in a test rather than in a comment. The full-theme comparison below is
 * what caught the plugin resetting `transitionDuration.DEFAULT` 150ms → 250ms,
 * a change no colour-focused test would have seen.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import postcss from 'postcss';
import tailwind from 'tailwindcss';
import resolveConfig from 'tailwindcss/resolveConfig';
import baseConfig from './tailwind.config.js';
import { heroUIContentGlob, heroUIPlugin } from './tailwind.heroui.js';

type Nested = { [key: string]: unknown };

// The HeroUI plugin registers its colours as opacity-aware functions rather than
// strings (`danger` resolves to `hsl(var(--heroui-danger) / <alpha>)`), so a leaf
// has to be invoked before it can be compared to the app's plain-string tokens.
const renderLeaf = (entry: unknown): string => {
  if (typeof entry !== 'function') return JSON.stringify(entry);
  try {
    return String((entry as (options: Record<string, string>) => string)({
      opacityValue: '1',
      opacityVariable: '--tw-probe',
    }));
  } catch {
    // Not a colour function. Fall back to the source text rather than a generic
    // marker, so a changed implementation still shows up as a difference.
    return String(entry);
  }
};

const flatten = (value: Nested, prefix = ''): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value ?? {})) {
    const name = prefix ? `${prefix}-${key}` : key;
    if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
      Object.assign(out, flatten(entry as Nested, name));
    } else {
      out[name.replace(/-DEFAULT$/, '')] = renderLeaf(entry);
    }
  }
  return out;
};

const configWithoutHeroUI = {
  ...baseConfig,
  content: (baseConfig.content as string[]).filter((glob) => glob !== heroUIContentGlob),
  plugins: (baseConfig.plugins as unknown[]).filter((plugin) => plugin !== heroUIPlugin),
};

/**
 * Flattens EVERY group in the resolved theme, not a hand-picked subset. A
 * curated list is the wrong shape for this test: the risk being guarded against
 * is a plugin quietly redefining something, and the groups nobody thought to
 * list are exactly where that would hide — `transitionDuration` was precisely
 * that case. This covers boxShadow, lineHeight, borderWidth, opacity, keyframes,
 * animation, screens, zIndex and the rest by enumerating whatever Tailwind
 * resolved (~129 groups, ~7,900 tokens).
 */
const themeSlice = (config: unknown) => {
  const theme = (resolveConfig(config as any) as any).theme as Record<string, unknown>;
  const groups: Record<string, Record<string, string>> = {};

  for (const [group, value] of Object.entries(theme)) {
    groups[group] =
      value && typeof value === 'object' && !Array.isArray(value)
        ? flatten(value as Nested)
        : { [group]: renderLeaf(value) };
  }

  return groups;
};

describe('HeroUI Tailwind bridge', () => {
  const before = themeSlice(configWithoutHeroUI);
  const after = themeSlice(baseConfig);

  it('is actually installed in the project config', () => {
    expect((baseConfig.plugins as unknown[])).toContain(heroUIPlugin);
    expect(baseConfig.content as string[]).toContain(heroUIContentGlob);
  });

  it('compares a real theme, not an empty one', () => {
    // Without this the suite could pass by measuring nothing at all.
    const groups = Object.keys(before);
    const tokenCount = groups.reduce((sum, group) => sum + Object.keys(before[group]).length, 0);

    expect(groups.length).toBeGreaterThan(50);
    expect(tokenCount).toBeGreaterThan(1000);

    // The groups the review called out explicitly, plus the ones HeroUI's
    // `layout` option writes into — if any of these ever stopped being covered
    // the diff below would go quiet about them.
    for (const group of [
      'colors', 'boxShadow', 'lineHeight', 'fontSize', 'fontFamily', 'fontWeight',
      'borderRadius', 'borderWidth', 'spacing', 'opacity', 'keyframes', 'animation',
      'screens', 'zIndex', 'transitionProperty', 'transitionDuration', 'letterSpacing',
      'width', 'height', 'padding', 'margin', 'gap', 'ringWidth', 'ringColor',
      'backgroundColor', 'textColor', 'borderColor', 'divideColor', 'outlineColor',
    ]) {
      expect(groups).toContain(group);
    }
  });

  it('leaves every existing token in every theme group untouched', () => {
    const altered: string[] = [];

    for (const group of Object.keys(before)) {
      for (const [name, value] of Object.entries(before[group])) {
        const now = after[group]?.[name];
        if (now !== value) altered.push(`${group}.${name}: ${value} -> ${now ?? 'REMOVED'}`);
      }
    }

    expect(altered).toEqual([]);
  });

  it('keeps the app animation timing, which the plugin tries to slow to 250ms', () => {
    // Regression lock for the one real collision found: without the pin in
    // tailwind.config.js every `transition-*`/`animate-*` utility with no
    // explicit duration would run 100ms slower across the whole app.
    expect(after.transitionDuration.DEFAULT).toBe(JSON.stringify('150ms'));
    expect(after.animationDuration.DEFAULT).toBe(JSON.stringify('150ms'));
  });

  it.each(['boxShadow', 'lineHeight', 'borderWidth', 'opacity', 'keyframes', 'animation'])(
    'adds to %s without redefining an existing entry',
    (group) => {
      const existing = Object.keys(before[group]);
      const overwritten = existing.filter((name) => after[group][name] !== before[group][name]);

      expect(overwritten).toEqual([]);
      // Sanity: the group really does hold entries, so "nothing overwritten" means something.
      expect(existing.length).toBeGreaterThan(0);
    },
  );

  it('keeps the six shared colour names bound to the app CSS variables', () => {
    for (const name of ['primary', 'secondary', 'background', 'foreground', 'success', 'warning']) {
      expect(after.colors[name]).toBe(JSON.stringify(`hsl(var(--${name}))`));
    }
  });

  it('adds the tokens HeroUI components need and the app did not have', () => {
    for (const name of ['danger', 'default-100', 'content1', 'divider', 'focus', 'primary-100']) {
      expect(before.colors[name]).toBeUndefined();
      expect(after.colors[name]).toBeDefined();
    }
  });
});

describe('application design tokens', () => {
  it('maps each named radius to a distinct scale step', () => {
    const radius = (resolveConfig(baseConfig as any) as any).theme.borderRadius as Record<string, string>;
    const applicationScale = ['sm', 'md', 'lg', 'xl', '2xl', '3xl', '4xl'].map((step) => radius[step]);

    expect(applicationScale).toEqual([
      '0.375rem',
      'var(--radius-sm)',
      'var(--radius-md)',
      'var(--radius-lg)',
      'var(--radius-xl)',
      'var(--radius-2xl)',
      '2rem',
    ]);
    expect(new Set(applicationScale).size).toBe(applicationScale.length);
  });
});

describe('HeroUI emitted CSS variables', () => {
  const compile = async () =>
    (
      await postcss([
        tailwind({
          ...baseConfig,
          content: [{ raw: 'bg-danger bg-default-100 bg-primary', extension: 'html' }],
          corePlugins: { preflight: false },
        } as any),
      ]).process('@tailwind base;@tailwind utilities;', { from: undefined })
    ).css;

  it('paints danger with Wasla error red, not HeroUI magenta', async () => {
    const css = await compile();
    const light = css.slice(0, css.indexOf('.dark'));

    // --destructive: 0 72% 41% (#ba1a1a). HeroUI's stock danger is 339°.
    expect(light).toContain('--heroui-danger: 0 72% 41%');
    expect(light).not.toMatch(/--heroui-danger:\s*339/);
  });

  it('derives the primary ramp from the app blue (218°), not HeroUI blue (212°)', async () => {
    const css = await compile();
    const light = css.slice(0, css.indexOf('.dark'));

    expect(light).toContain('--heroui-primary: 218 70% 40%');
    expect(light).toMatch(/--heroui-primary-100:\s*218 70%/);
    expect(light).not.toMatch(/--heroui-primary-500:\s*212/);
  });

  it('uses pure black copy and pure white surfaces in the light theme', async () => {
    const { light } = await heroUiThemeVariables();
    for (const shade of FOREGROUND_SHADES) {
      expect(parseHsl(light[`--heroui-foreground-${shade}`])).toEqual([0, 0, 0]);
    }
    for (const name of ['background', 'content1', 'content2', 'content3', 'content4', 'default-100']) {
      expect(parseHsl(light[`--heroui-${name}`])).toEqual([0, 0, 100]);
    }
  });

  it('inverts the dark ramp so tinted fills stay subtle on a dark canvas', async () => {
    const css = await compile();
    const dark = css.slice(css.indexOf('.dark'));

    const lightnessOf = (name: string) =>
      Number(dark.match(new RegExp(`--heroui-${name}:\\s*[\\d.]+ [\\d.]+% ([\\d.]+)%`))?.[1]);

    expect(lightnessOf('primary-100')).toBeLessThan(lightnessOf('primary-900'));
  });
});

/**
 * ─────────────────────────────────────────────────────────────────────────────
 * Drift guard: index.css is the single source of truth for Wasla's palette
 * ─────────────────────────────────────────────────────────────────────────────
 * tailwind.heroui.js declares HeroUI's colours as hand-written HSL literals
 * copied from app/styles/index.css. Nothing stopped those two from diverging:
 * a designer could retune `--primary` and every test above would still pass,
 * because they only compare the theme to ITSELF. HeroUI would then keep painting
 * its widgets in last month's brand colour.
 *
 * This block closes that by reading BOTH sides from their real artefacts:
 *
 *   left  — the `--*` custom properties declared in index.css `:root` / `.dark`
 *   right — the `--heroui-*` variables the bridge actually emits, taken from a
 *           real Tailwind compile of the project config
 *
 * No expected value is written down here. The only thing this file states is the
 * NAME correspondence (`--destructive` ↔ `--heroui-danger`, `--ring` ↔
 * `--heroui-focus`), which is a mapping decision, not a colour. Change a number
 * in index.css without changing tailwind.heroui.js and these tests fail.
 *
 * No helper export was needed from tailwind.heroui.js: the bridge is already
 * reachable as the plugin inside `baseConfig`, so the Tailwind build is untouched.
 */

/** The pairs the review asked to lock. Names only — never values. */
const SYNCED_TOKENS = [
  { cssVar: '--background', heroUiVar: '--heroui-background' },
  { cssVar: '--foreground', heroUiVar: '--heroui-foreground' },
  { cssVar: '--primary', heroUiVar: '--heroui-primary' },
  { cssVar: '--secondary', heroUiVar: '--heroui-secondary' },
  // HeroUI has no `destructive`; its error colour is called `danger`.
  { cssVar: '--destructive', heroUiVar: '--heroui-danger' },
  { cssVar: '--success', heroUiVar: '--heroui-success' },
  { cssVar: '--warning', heroUiVar: '--heroui-warning' },
  // HeroUI's focus ring token corresponds to the app's `--ring`.
  { cssVar: '--ring', heroUiVar: '--heroui-focus' },
];

/**
 * Anchored to this file rather than to `process.cwd()`, and read off disk rather
 * than imported. Two tempting shortcuts do NOT work here and both fail silently:
 * `new URL('./…', import.meta.url)` is rewritten by Vite's asset handling into a
 * non-file URL, and `import … from './…index.css?raw'` returns an empty string
 * because Vitest stubs CSS out by default (`css: false`) — which would make
 * every comparison below pass against nothing. Single-argument `fileURLToPath`
 * is not rewritten, so it stays a real path.
 */
const indexCssPath = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  'app',
  'styles',
  'index.css',
);

/**
 * Collects the custom properties declared under an exact selector. index.css
 * declares `:root` more than once, so every matching rule is merged in document
 * order — later declarations win, which is what the browser does too.
 */
const cssCustomProperties = (selector: string) => {
  const root = postcss.parse(readFileSync(indexCssPath, 'utf8'));
  const properties: Record<string, string> = {};

  root.walkRules((rule) => {
    if (rule.selector.trim() !== selector) return;
    rule.walkDecls((declaration) => {
      if (declaration.prop.startsWith('--')) {
        properties[declaration.prop] = declaration.value.trim();
      }
    });
  });

  return properties;
};

/**
 * The `--heroui-*` variables from a real compile. They land in the utilities
 * layer, not base — compiling `@tailwind base` alone yields none of them, which
 * is why both directives are present.
 */
let heroUiVariablesCache: Promise<{ light: Record<string, string>; dark: Record<string, string> }>;

const heroUiThemeVariables = () => {
  heroUiVariablesCache ??= (async () => {
    const result = await postcss([
      tailwind({
        ...baseConfig,
        content: [{ raw: 'bg-primary', extension: 'html' }],
        corePlugins: { preflight: false },
      } as any),
    ]).process('@tailwind base;@tailwind utilities;', { from: undefined });

    const light: Record<string, string> = {};
    const dark: Record<string, string> = {};

    result.root.walkRules((rule) => {
      let target: Record<string, string> | null = null;
      if (rule.selector.includes('[data-theme="dark"]')) target = dark;
      else if (rule.selector.includes('[data-theme="light"]')) target = light;
      if (!target) return;

      rule.walkDecls((declaration) => {
        if (declaration.prop.startsWith('--heroui-')) {
          target[declaration.prop] = declaration.value.trim();
        }
      });
    });

    return { light, dark };
  })();

  return heroUiVariablesCache;
};

/** Both sides speak Tailwind's channel syntax: `218 70% 40%`. */
const parseHsl = (value: string | undefined) => {
  const match = /^([\d.]+)\s+([\d.]+)%\s+([\d.]+)%$/.exec(value ?? '');
  if (!match) return null;
  // Rounded so a future value that survives HeroUI's colour round-trip as
  // 39.999999% still compares equal to the 40% written in index.css.
  return [match[1], match[2], match[3]].map((part) => Math.round(Number(part) * 100) / 100);
};

describe('HeroUI palette is in sync with index.css', () => {
  const themes = [
    { name: 'light', selector: ':root', side: 'light' as const },
    { name: 'dark', selector: '.dark', side: 'dark' as const },
  ];

  it('reads a populated palette out of index.css', () => {
    // If the structure of index.css ever changes so this parse comes back empty,
    // every comparison below would pass vacuously. Fail loudly instead.
    for (const { selector } of themes) {
      const properties = cssCustomProperties(selector);
      expect(Object.keys(properties).length).toBeGreaterThan(20);
      for (const { cssVar } of SYNCED_TOKENS) {
        expect(properties[cssVar], `${selector} is missing ${cssVar}`).toBeDefined();
      }
    }
  });

  it('locks exactly the tokens the review listed', () => {
    expect(SYNCED_TOKENS.map((token) => token.cssVar)).toEqual([
      '--background', '--foreground', '--primary', '--secondary',
      '--destructive', '--success', '--warning', '--ring',
    ]);
  });

  const cases = themes.flatMap(({ name, selector, side }) =>
    SYNCED_TOKENS.map((token) => ({ theme: name, selector, side, ...token })),
  );

  it.each(cases)(
    '$theme: $cssVar in index.css equals $heroUiVar from the bridge',
    async ({ selector, side, cssVar, heroUiVar }) => {
      const fromCss = parseHsl(cssCustomProperties(selector)[cssVar]);
      const fromBridge = parseHsl((await heroUiThemeVariables())[side][heroUiVar]);

      // Both must be present AND parse — a missing variable on either side is a
      // failure, not a pass. That is what makes this a real drift guard.
      expect(fromCss, `${cssVar} not found or unparsable in index.css ${selector}`).not.toBeNull();
      expect(fromBridge, `${heroUiVar} not emitted by the HeroUI bridge (${side})`).not.toBeNull();
      expect(fromBridge).toEqual(fromCss);
    },
  );

  it('emits a full HeroUI variable block, so a silent no-op compile cannot pass', async () => {
    const { light, dark } = await heroUiThemeVariables();

    expect(Object.keys(light).length).toBeGreaterThan(50);
    expect(Object.keys(dark).length).toBeGreaterThan(50);
  });
});

/**
 * ─────────────────────────────────────────────────────────────────────────────
 * The `foreground` ramp must exist, not just `--heroui-foreground`
 * ─────────────────────────────────────────────────────────────────────────────
 * Handing HeroUI a bare string for `foreground` sets `--heroui-foreground` and
 * DELETES `--heroui-foreground-50..900` — the documented consequence of replacing
 * a scale entry with a scalar. Nothing failed when that happened: the app's own
 * `foreground` token still won `text-foreground`, so every colour test passed
 * while `text-foreground-400` and `text-foreground-500` — which DateInput,
 * DatePicker, NumberInput and Listbox render for placeholder, description and
 * disabled text — pointed at a variable that did not exist. An undefined `var()`
 * makes the browser drop the whole declaration, so that text quietly rendered at
 * full body-text strength instead of muted. No build error, no failing test.
 *
 * These tests make that state impossible to reach again.
 */
const FOREGROUND_SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900];

/** Compiles the project config against an explicit list of class names. */
const compileUtilities = async (classNames: string) =>
  (
    await postcss([
      tailwind({
        ...baseConfig,
        content: [{ raw: classNames, extension: 'html' }],
        corePlugins: { preflight: false },
      } as any),
    ]).process('@tailwind base;@tailwind utilities;', { from: undefined })
  ).root;

/**
 * The `--heroui-*` variables a generated utility points `var()` at, split by
 * whether they must exist. HeroUI emits colours as
 * `hsl(var(--heroui-x) / var(--heroui-x-opacity, var(--tw-text-opacity)))`: the
 * colour itself has no fallback and MUST be declared, while the `-opacity`
 * override is deliberately absent for most tokens and falls back to Tailwind's
 * own opacity variable. So optionality is read from the syntax — a `var()` with
 * a comma has a fallback — rather than guessed from the variable's name.
 */
const variablesReferencedBy = async (className: string) => {
  const root = await compileUtilities(className);
  const mandatory: string[] = [];
  const optional: string[] = [];

  root.walkRules((rule) => {
    // Escaped colon for variant classes, e.g. `.placeholder\:text-foreground-500`.
    if (!rule.selector.includes(className.replace(':', '\\:'))) return;
    rule.walkDecls((declaration) => {
      for (const match of declaration.value.matchAll(/var\((--heroui-[\w-]+)\s*([,)])/g)) {
        (match[2] === ',' ? optional : mandatory).push(match[1]);
      }
    });
  });

  return { mandatory, optional };
};

/**
 * All of `@heroui/theme`'s class strings. The dist directory is derived from the
 * content glob the bridge already exports, so this cannot drift from what
 * Tailwind scans. Used to find every foreground shade HeroUI relies on, across
 * all components rather than only the ones a test happens to render.
 */
const heroUIThemeSources = () => {
  const distDirectory = heroUIContentGlob.slice(0, heroUIContentGlob.indexOf('/**'));
  const sources: string[] = [];

  const walk = (directory: string) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const full = path.join(directory, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(?:js|mjs)$/.test(entry.name)) sources.push(readFileSync(full, 'utf8'));
    }
  };

  walk(distDirectory);
  return sources.join('\n');
};

describe('HeroUI foreground ramp', () => {
  it.each(['light', 'dark'] as const)('emits every foreground shade in the %s theme', async (side) => {
    const variables = (await heroUiThemeVariables())[side];
    const missing = FOREGROUND_SHADES.filter(
      (shade) => !(`--heroui-foreground-${shade}` in variables),
    );

    expect(missing).toEqual([]);
  });

  it.each(['light', 'dark'] as const)('keeps every %s shade a parsable colour', async (side) => {
    const variables = (await heroUiThemeVariables())[side];
    const unparsable = FOREGROUND_SHADES.filter(
      (shade) => parseHsl(variables[`--heroui-foreground-${shade}`]) === null,
    );

    expect(unparsable).toEqual([]);
  });

  it('keeps DEFAULT pinned to --foreground in index.css, not taken from the ramp', async () => {
    const { light, dark } = await heroUiThemeVariables();

    // Sync with index.css — read from the stylesheet, never restated here.
    expect(parseHsl(light['--heroui-foreground'])).toEqual(
      parseHsl(cssCustomProperties(':root')['--foreground']),
    );
    expect(parseHsl(dark['--heroui-foreground'])).toEqual(
      parseHsl(cssCustomProperties('.dark')['--foreground']),
    );

    // Light copy is black; dark mode retains its separate text ramp.
    expect(light['--heroui-foreground']).toBe(light['--heroui-foreground-900']);
    expect(dark['--heroui-foreground']).not.toBe(dark['--heroui-foreground-900']);
  });

  it.each(['light', 'dark'] as const)(
    'builds the %s ramp from one neutral instead of HeroUI stock shades',
    async (side) => {
      const variables = (await heroUiThemeVariables())[side];
      const parsed = FOREGROUND_SHADES.map((shade) =>
        parseHsl(variables[`--heroui-foreground-${shade}`]),
      );

      expect(parsed.filter((value) => value === null)).toEqual([]);

      // Presence alone is not enough. HeroUI MERGES a partial scale with its own
      // theme, so dropping one shade from the bridge does not leave the variable
      // undefined — it silently restores the vendor's 240° grey and every
      // presence check still passes. The ramp's real invariant is that only
      // lightness moves: one hue, one saturation across all ten steps. HeroUI's
      // stock ramp mixes hues (0 and 240) and saturations (0%, 3.83%, 5.88%…),
      // so a single shade falling back to it breaks this.
      expect([...new Set(parsed.map((value) => value?.[0]))]).toHaveLength(1);
      expect([...new Set(parsed.map((value) => value?.[1]))]).toHaveLength(1);
    },
  );

  it.each(['dark'] as const)(
    'shares the %s neutral ramp with `default`, as HeroUI does',
    async (side) => {
      const variables = (await heroUiThemeVariables())[side];

      // HeroUI's own themes emit byte-identical foreground-N and default-N. The
      // bridge deliberately reproduces that by feeding both from one neutral, so
      // any divergence means the two have drifted apart.
      for (const shade of FOREGROUND_SHADES) {
        expect(variables[`--heroui-foreground-${shade}`]).toBe(
          variables[`--heroui-default-${shade}`],
        );
      }
    },
  );

  it('inverts the dark ramp, so muted text stays readable on a dark canvas', async () => {
    const { dark } = await heroUiThemeVariables();
    const lightnessOf = (value: string) => parseHsl(value)?.[2] ?? Number.NaN;

    // Dark mode retains its readable inverted ramp.
    expect(lightnessOf(dark['--heroui-foreground-50'])).toBeLessThan(
      lightnessOf(dark['--heroui-foreground-900']),
    );
  });

  it.each([
    { className: 'text-foreground-400', variable: '--heroui-foreground-400' },
    { className: 'text-foreground-500', variable: '--heroui-foreground-500' },
  ])('$className resolves to a variable that is actually defined', async ({ className, variable }) => {
    const { mandatory } = await variablesReferencedBy(className);
    const { light, dark } = await heroUiThemeVariables();

    // The utility must exist, and must get its colour from the shade variable.
    expect(mandatory).toContain(variable);

    // Every variable it depends on without a fallback must be declared in BOTH
    // themes. Before the fix this resolved to --heroui-foreground-400/500,
    // declared in neither, so the browser discarded the whole `color` line.
    for (const name of mandatory) {
      expect(light, `${className} → ${name} undefined in light`).toHaveProperty(name);
      expect(dark, `${className} → ${name} undefined in dark`).toHaveProperty(name);
    }
  });

  it('defines every foreground shade @heroui/theme references anywhere', async () => {
    const referencedShades = [
      ...new Set(
        [...heroUIThemeSources().matchAll(/foreground-(\d{2,3})/g)].map((match) => Number(match[1])),
      ),
    ].sort((first, second) => first - second);

    // Guards the scan itself: HeroUI does use these classes, so an empty result
    // would mean the dist path is wrong and this test proves nothing.
    expect(referencedShades.length).toBeGreaterThan(0);

    const { light, dark } = await heroUiThemeVariables();
    const undefinedShades = referencedShades.filter(
      (shade) =>
        !(`--heroui-foreground-${shade}` in light) || !(`--heroui-foreground-${shade}` in dark),
    );

    expect(undefinedShades).toEqual([]);
  });
});
