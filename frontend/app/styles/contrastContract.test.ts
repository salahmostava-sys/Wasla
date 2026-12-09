import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';
import { describe, expect, it } from 'vitest';

/**
 * WCAG contrast for the tokens the design audit failed (artifacts/audit-design-ui.md
 * H-4 / M-5). Ratios are computed from the values actually declared in index.css,
 * so retuning a token below the threshold fails here rather than in review.
 */
const stylesDirectory = path.dirname(fileURLToPath(import.meta.url));
const indexCss = readFileSync(path.join(stylesDirectory, 'index.css'), 'utf8');
const tailwindConfig = readFileSync(path.join(stylesDirectory, '../../tailwind.config.js'), 'utf8');
const stylesheet = postcss.parse(indexCss);

const tokens = (selector: string) => {
  const values: Record<string, string> = {};
  stylesheet.walkRules((rule) => {
    if (rule.selector.trim() !== selector) return;
    rule.walkDecls((decl) => {
      if (decl.prop.startsWith('--')) values[decl.prop] = decl.value.trim();
    });
  });
  return values;
};

type Rgb = [number, number, number];

const fromHsl = (value: string): Rgb => {
  const match = /^(-?[\d.]+)\s+([\d.]+)%\s+([\d.]+)%/.exec(value);
  if (!match) throw new Error(`not an HSL triple: ${value}`);
  const h = Number(match[1]);
  const s = Number(match[2]) / 100;
  const l = Number(match[3]) / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0), f(8), f(4)].map((channel) => Math.round(channel * 255)) as Rgb;
};

const fromHex = (value: string): Rgb => {
  const hex = /#([0-9a-f]{6})/i.exec(value)?.[1];
  if (!hex) throw new Error(`not a hex colour: ${value}`);
  return [0, 2, 4].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16)) as Rgb;
};

const luminance = (rgb: Rgb) => {
  const [r, g, b] = rgb.map((channel) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrast = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const light = tokens(':root');
const dark = tokens('.dark');
const WHITE: Rgb = [255, 255, 255];

describe('contrast contract (WCAG 2.x)', () => {
  it.each([
    ['light', ':root'],
    ['dark', '.dark'],
  ] as const)('keeps %s filled action labels readable', (_name, selector) => {
    const theme = tokens(selector);
    for (const role of ['primary', 'destructive']) {
      expect(contrast(fromHsl(theme[`--${role}-foreground`]), fromHsl(theme[`--${role}`]))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(['--success-text', '--warning-text', '--info-text'])(
    'light %s clears 4.5:1 as text on white',
    (token) => {
      expect(contrast(fromHsl(light[token]), WHITE)).toBeGreaterThanOrEqual(4.5);
    },
  );

  it.each(['--success-text', '--warning-text', '--info-text'])(
    'dark %s clears 4.5:1 on the dark background and card',
    (token) => {
      const text = fromHsl(dark[token]);
      expect(contrast(text, fromHsl(dark['--background']))).toBeGreaterThanOrEqual(4.5);
      expect(contrast(text, fromHsl(dark['--card']))).toBeGreaterThanOrEqual(4.5);
    },
  );

  it.each(['success', 'warning', 'info'])('keeps %s labels readable on the role fill in both themes', (role) => {
    for (const theme of [light, dark]) {
      expect(contrast(fromHsl(theme[`--${role}-foreground`]), fromHsl(theme[`--${role}`]))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('routes text-success / text-warning / text-info to the text shades', () => {
    for (const role of ['success', 'warning', 'info']) {
      expect(tailwindConfig).toContain(`DEFAULT: "hsl(var(--${role}-text))"`);
    }
  });

  it.each([
    ['light', ':root'],
    ['dark', '.dark'],
  ] as const)('keeps %s primary and secondary ink at AA on cards and on the canvas', (_name, selector) => {
    const theme = tokens(selector);
    for (const ink of ['--foreground', '--muted-foreground']) {
      expect(contrast(fromHsl(theme[ink]), fromHsl(theme['--card']))).toBeGreaterThanOrEqual(4.5);
      expect(contrast(fromHsl(theme[ink]), fromHsl(theme['--background']))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each([
    ['light', ':root'],
    ['dark', '.dark'],
  ] as const)('keeps %s sidebar labels readable on the rail and on its hover and selected rows', (_name, selector) => {
    const theme = tokens(selector);
    const rail = fromHsl(theme['--sidebar-background']);
    for (const ink of ['--sidebar-foreground', '--sidebar-muted']) {
      expect(contrast(fromHsl(theme[ink]), rail), ink).toBeGreaterThanOrEqual(4.5);
    }
    // The selected row is a pale-primary pill with primary ink; a hovered row is the
    // soft fill with full ink. Neither sets its label in white any more.
    expect(contrast(fromHsl(theme['--sidebar-active-foreground']), fromHsl(theme['--sidebar-active']))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(fromHsl(theme['--sidebar-accent-foreground']), fromHsl(theme['--sidebar-accent']))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(fromHsl(theme['--sidebar-foreground']), fromHsl(theme['--sidebar-accent']))).toBeGreaterThanOrEqual(4.5);
    // The brand mark and focus ring stay visible against the rail (WCAG 1.4.11).
    expect(contrast(fromHsl(theme['--sidebar-primary']), rail)).toBeGreaterThanOrEqual(3);
  });

  it('paints a white rail in light mode', () => {
    expect(tokens(':root')['--sidebar-background']).toBe('0 0% 100%');
  });

  const TILE_TONES = ['primary', 'success', 'warning', 'destructive', 'info', 'neutral'] as const;

  it.each([
    ['light', ':root'],
    ['dark', '.dark'],
  ] as const)('keeps primary and secondary ink readable on every %s summary tile', (_name, selector) => {
    const theme = tokens(selector);
    for (const tone of TILE_TONES) {
      const tile = fromHex(theme[`--ds-tile-${tone}`]);
      for (const ink of ['--foreground', '--muted-foreground']) {
        expect(contrast(fromHsl(theme[ink]), tile), `${ink} on ${tone}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('draws field borders at 3:1 or more against their surface in both themes (WCAG 1.4.11)', () => {
    expect(contrast(fromHsl(light['--input']), WHITE)).toBeGreaterThanOrEqual(3);
    expect(contrast(fromHex(light['--ds-field-border']), fromHex(light['--ds-field-bg']))).toBeGreaterThanOrEqual(3);

    expect(contrast(fromHsl(dark['--input']), fromHsl(dark['--background']))).toBeGreaterThanOrEqual(3);
    expect(contrast(fromHsl(dark['--input']), fromHsl(dark['--card']))).toBeGreaterThanOrEqual(3);
    expect(contrast(fromHex(dark['--ds-field-border']), fromHex(dark['--ds-field-bg']))).toBeGreaterThanOrEqual(3);
  });
});
