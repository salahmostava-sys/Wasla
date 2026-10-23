/** Verifies the application's emitted CSS rather than Tailwind's removed resolveConfig API. */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import postcss from 'postcss';
import tailwind from '@tailwindcss/postcss';
import baseConfig from './tailwind.config.js';
import { heroUIContentGlob, heroUIPlugin } from './tailwind.heroui.js';

const projectDirectory = path.dirname(fileURLToPath(import.meta.url));

const probeClasses =
  'bg-danger bg-default-100 bg-primary bg-secondary bg-background bg-foreground bg-success bg-warning text-foreground-400 text-foreground-500 rounded-sm rounded-md rounded-lg rounded-xl rounded-2xl rounded-3xl rounded-4xl shadow-sm shadow transition-colors animate-in ring outline-hidden flex-shrink-0';

const compiled = new Map<string, Promise<postcss.Root>>();

const compileStyles = (withoutHeroUI = false) => {
  const key = withoutHeroUI ? 'without' : 'with';
  let result = compiled.get(key);
  if (!result) {
    let source = readFileSync(path.join(projectDirectory, 'app/styles/index.css'), 'utf8');
    if (withoutHeroUI)
      source = source.replace(
        '../../tailwind.config.js',
        '../../test/fixtures/tailwind.without-heroui.js',
      );
    source += `\n@source inline("${probeClasses}");`;
    result = postcss([tailwind({ base: projectDirectory, optimize: false })])
      .process(source, {
        from: path.join(projectDirectory, 'app/styles/index.css'),
      })
      .then((result) => postcss.parse(result.css));
    compiled.set(key, result);
  }
  return result;
};

const utilityDeclarations = (root: postcss.Root, selector: string) => {
  const declarations: Record<string, string> = {};
  root.walkRules((rule) => {
    if (rule.selector !== selector) return;
    for (const node of rule.nodes) {
      if (node.type === 'decl') declarations[node.prop] = node.value;
    }
  });
  return declarations;
};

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
    const result = await compileStyles();

    const light: Record<string, string> = {};
    const dark: Record<string, string> = {};

    const themeRoots: Record<string, Record<string, string>> = {
      ':root': light,
      '.light': light,
      '[data-theme="light"]': light,
      '.dark': dark,
      '[data-theme="dark"]': dark,
    };
    result.walkRules((rule) => {
      for (const selector of rule.selectors) {
        const target = themeRoots[selector];
        if (!target) continue;
        rule.walkDecls((declaration) => {
          if (declaration.prop.startsWith('--heroui-'))
            target[declaration.prop] = declaration.value.trim();
        });
      }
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
  const root = await compileStyles();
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

describe('HeroUI Tailwind bridge', () => {
  it('is installed and scans the resolved HeroUI theme', () => {
    expect(baseConfig.plugins).toContain(heroUIPlugin);
    expect(baseConfig.content).toContain(heroUIContentGlob);
  });

  it('does not repaint or resize existing utilities when the plugin is added', async () => {
    const before = await compileStyles(true);
    const after = await compileStyles();
    const selectors = new Set<string>();
    before.walkRules((rule) => {
      if (
        rule.parent?.type === 'atrule' &&
        rule.parent.name === 'layer' &&
        rule.parent.params === 'utilities' &&
        /^\.[\w\\-]+$/.test(rule.selector)
      )
        selectors.add(rule.selector);
    });
    expect(selectors.size).toBeGreaterThan(500);
    const altered = [...selectors].filter(
      (selector) =>
        JSON.stringify(utilityDeclarations(before, selector)) !==
        JSON.stringify(utilityDeclarations(after, selector)),
    );
    expect(altered).toEqual([]);
  });

  it('keeps transition and entry animation timing at 150ms', async () => {
    const root = await compileStyles();
    expect(utilityDeclarations(root, '.transition-colors')['transition-duration']).toBe(
      'var(--tw-duration, var(--default-transition-duration))',
    );
    expect(utilityDeclarations(root, ':root, :host')['--default-transition-duration']).toBe(
      '150ms',
    );
    expect(utilityDeclarations(root, '.animate-in')['animation-duration']).toBe('150ms');
  });

  it.each(['primary', 'secondary', 'background', 'foreground', 'success', 'warning'])(
    'keeps %s bound to the application token',
    async (name) => {
      const root = await compileStyles();
      expect(utilityDeclarations(root, `.bg-${name}`)['background-color']).toBe(
        `hsl(var(--${name}))`,
      );
    },
  );
});

describe('application design tokens', () => {
  it('keeps scoped component overrides in the same layer before generated utilities', async () => {
    const root = await compileStyles();
    const selectors = ['.app-content-shell .bg-primary', '.bg-primary'];
    const layers: string[] = [];
    const order: string[] = [];
    root.walkRules((rule) => {
      if (!selectors.includes(rule.selector)) return;
      order.push(rule.selector);
      if (rule.parent?.type === 'atrule' && rule.parent.name === 'layer') {
        layers.push(rule.parent.params);
      }
    });
    expect(order).toEqual(selectors);
    expect(layers).toEqual(['utilities', 'utilities']);
  });

  it('preserves distinct application radius steps in compiled CSS', async () => {
    const root = await compileStyles();
    expect(
      ['sm', 'md', 'lg', 'xl', '2xl', '3xl', '4xl'].map(
        (step) => utilityDeclarations(root, `.rounded-${step}`)['border-radius'],
      ),
    ).toEqual([
      '0.375rem',
      'var(--radius-sm)',
      'var(--radius-md)',
      'var(--radius-lg)',
      'var(--radius-xl)',
      'var(--radius-2xl)',
      '2rem',
    ]);
  });

  it('preserves the small shadow, focus outline and legacy flex sizing', async () => {
    const root = await compileStyles();
    expect(utilityDeclarations(root, '.shadow-sm')['--tw-shadow']).toContain('1px 2px');
    let forcedColorOutline: string | undefined;
    root.walkAtRules('media', (rule) => {
      if (
        rule.params !== '(forced-colors: active)' ||
        rule.parent?.type !== 'rule' ||
        rule.parent.selector !== '.outline-hidden'
      )
        return;
      rule.walkDecls('outline', (declaration) => {
        forcedColorOutline = declaration.value;
      });
    });
    expect(forcedColorOutline).toBe('2px solid transparent');
    expect(utilityDeclarations(root, '.flex-shrink-0')['flex-shrink']).toBe('0');
  });
});

describe('HeroUI emitted CSS variables', () => {
  it('paints danger with Wasla error red, not HeroUI magenta', async () => {
    const { light: variables } = await heroUiThemeVariables();
    const light = Object.entries(variables)
      .map(([key, value]) => `${key}: ${value}`)
      .join(';');

    // --destructive: 0 72% 41% (#ba1a1a). HeroUI's stock danger is 339°.
    expect(light).toContain('--heroui-danger: 0 72% 41%');
    expect(light).not.toMatch(/--heroui-danger:\s*339/);
  });

  it('derives the primary ramp from the app blue (218°), not HeroUI blue (212°)', async () => {
    const { light: variables } = await heroUiThemeVariables();
    const light = Object.entries(variables)
      .map(([key, value]) => `${key}: ${value}`)
      .join(';');

    expect(light).toContain('--heroui-primary: 218 70% 40%');
    expect(light).toMatch(/--heroui-primary-100:\s*218 70%/);
    expect(light).not.toMatch(/--heroui-primary-500:\s*212/);
  });

  it('gives the light theme a real neutral ladder below its white surfaces', async () => {
    const { light } = await heroUiThemeVariables();
    const lightness = (name: string) => parseHsl(light[`--heroui-${name}`])?.[2] ?? Number.NaN;

    // Cards are white; the canvas and the quiet fills sit just below them.
    expect(lightness('content1')).toBe(100);
    expect(lightness('content2')).toBeGreaterThan(lightness('content3'));
    expect(lightness('content3')).toBeGreaterThan(lightness('content4'));
    expect(lightness('default-100')).toBeLessThan(100);

    // Copy darkens step by step instead of every shade collapsing to one black.
    const ramp = FOREGROUND_SHADES.map((shade) => lightness(`foreground-${shade}`));
    expect([...ramp].sort((a, b) => b - a)).toEqual(ramp);
    expect(new Set(ramp).size).toBe(FOREGROUND_SHADES.length);
  });

  it('inverts the dark ramp so tinted fills stay subtle on a dark canvas', async () => {
    const { dark: variables } = await heroUiThemeVariables();
    const dark = Object.entries(variables)
      .map(([key, value]) => `${key}: ${value}`)
      .join(';');

    const lightnessOf = (name: string) =>
      Number(dark.match(new RegExp(`--heroui-${name}:\\s*[\\d.]+ [\\d.]+% ([\\d.]+)%`))?.[1]);

    expect(lightnessOf('primary-100')).toBeLessThan(lightnessOf('primary-900'));
  });
});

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
      '--background',
      '--foreground',
      '--primary',
      '--secondary',
      '--destructive',
      '--success',
      '--warning',
      '--ring',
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

describe('HeroUI foreground ramp', () => {
  it.each(['light', 'dark'] as const)(
    'emits every foreground shade in the %s theme',
    async (side) => {
      const variables = (await heroUiThemeVariables())[side];
      const missing = FOREGROUND_SHADES.filter(
        (shade) => !(`--heroui-foreground-${shade}` in variables),
      );

      expect(missing).toEqual([]);
    },
  );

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

    // Neither theme takes DEFAULT from its ramp: both are pinned to the copy token.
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
  ])(
    '$className resolves to a variable that is actually defined',
    async ({ className, variable }) => {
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
    },
  );

  it('defines every foreground shade @heroui/theme references anywhere', async () => {
    const referencedShades = [
      ...new Set(
        [...heroUIThemeSources().matchAll(/foreground-(\d{2,3})/g)].map((match) =>
          Number(match[1]),
        ),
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
