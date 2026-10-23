/**
 * Readable ink for text drawn on a platform's brand colour.
 *
 * Platform colours come from the database (apps.brand_color / apps.text_color,
 * DESIGN.md §2), so the text colour on top of them cannot be a design token: it has
 * to be decided per colour. A stored text_color is respected — but only while it is
 * actually readable on its brand colour. The browser review found stored pairs such
 * as white on cyan (1.4:1) and green on yellow (2.9:1); those fall back to whichever
 * of black or white reads better.
 *
 * Contrast is the WCAG 2.x ratio, not a brightness heuristic: the old YIQ threshold
 * picked white for mid-tones (e.g. #20975e) where black is the readable choice.
 * Black and white here are inks, not surfaces — the §2 "Black Ink" rule.
 */
/* ui-audit-ignore-file hex-literal -- computed ink for a DB-provided brand colour */
const INK_DARK = '#000000';
const INK_LIGHT = '#ffffff';

/** WCAG AA for normal text. Platform labels are small (12–15px), so no large-text relief. */
export const MIN_TEXT_CONTRAST = 4.5;

type Rgb = readonly [number, number, number];

/** `#rgb` / `#rrggbb` (with or without `#`, alpha ignored) → [r, g, b]; anything else → null. */
export function parseHexColor(value: string | null | undefined): Rgb | null {
  if (!value) return null;
  let hex = value.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3,4}$/i.test(hex)) hex = hex.slice(0, 3).split('').map((c) => c + c).join('');
  if (!/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(hex)) return null;
  return [0, 2, 4].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as unknown as Rgb;
}

function relativeLuminance([r, g, b]: Rgb): number {
  const channel = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** WCAG contrast ratio between two hex colours, or null if either is not a hex colour. */
export function contrastRatio(a: string | null | undefined, b: string | null | undefined): number | null {
  const ca = parseHexColor(a);
  const cb = parseHexColor(b);
  if (!ca || !cb) return null;
  const [hi, lo] = [relativeLuminance(ca), relativeLuminance(cb)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Black or white, whichever has the higher contrast on `background`. */
export function getContrastTextColor(background: string): string {
  const rgb = parseHexColor(background);
  if (!rgb) {
    const isLight = ['yellow', 'lime', 'cyan', 'white'].some((c) => (background ?? '').toLowerCase().includes(c));
    return isLight ? INK_DARK : INK_LIGHT;
  }
  const lum = relativeLuminance(rgb);
  // contrast with black = (L + 0.05) / 0.05 ; with white = 1.05 / (L + 0.05)
  return (lum + 0.05) / 0.05 >= 1.05 / (lum + 0.05) ? INK_DARK : INK_LIGHT;
}

/**
 * The text colour to draw on a platform's brand colour: the stored one when it is
 * readable there, otherwise the better of black and white. Unparseable colours are
 * passed through untouched (nothing can be judged), falling back to the computed ink.
 */
export function readablePlatformText(brandColor: string | null | undefined, storedText: string | null | undefined): string {
  if (!brandColor) return storedText || INK_LIGHT;
  const ratio = contrastRatio(brandColor, storedText);
  if (storedText && (ratio === null ? !parseHexColor(brandColor) : ratio >= MIN_TEXT_CONTRAST)) return storedText;
  return getContrastTextColor(brandColor);
}
